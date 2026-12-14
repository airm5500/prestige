/* global Ext, PrestigeChargement */

/*
 * Demande du 12/12 (ferke) : mise en place de la reserve a partir des anciennes fiches « R… » / « RV … ».
 * Une mise en place est creee par l'import d'un fichier (MajRapidesPanel, « Mise en place (import) ») ; cette carte
 * l'affiche :
 *  - une ligne par fiche R : son stock (en base et dans le fichier), le produit principal retrouve et comment
 *    (CIP sans le R, CIP sans le dernier chiffre, code grossiste, meme nom), la fiabilite, le rayon et la reserve du
 *    principal avant, la reserve et le total apres ;
 *  - une correspondance « a confirmer » se coche (colonne ✓) ; le principal se change par la colonne « Produit
 *    principal » (recherche par nom ou CIP) ; une ligne se retire (✕) ;
 *  - « Valider les lignes prêtes » : le stock de chaque fiche R est ajoute a la reserve de son principal, la fiche R
 *    passe a 0 ; confirmation dans le bouton (pas de fenetre surgissante) ; un refus reste sur sa ligne ;
 *  - « Rapport Excel » ; « Désactiver les fiches R » (lignes validees, stock 0), confirmation dans le bouton ;
 *  - « Terminer » ferme la mise en place (plus aucune ligne a valider) ; « Abandonner » retire les lignes non validees
 *    (une mise en place sans ligne validee est supprimee) ; l'annulation des lignes validees se fait depuis la liste.
 * Demande du 13/12 : prix de vente des deux produits ; « Réactiver » sur une ligne dont le principal est desactive
 * (question dans le bouton) ; « Imprimer » et « Rapport Excel » suivent le filtre « Afficher ».
 */
Ext.define('testextjs.view.stockmanagement.reserve.MiseEnPlaceGrid', {
    extend: 'Ext.grid.Panel',
    xtype: 'reservemiseenplacegrid',
    border: false,
    columnLines: true,
    cls: 'mr-grille mp-grille',

    statics: {
        BASE: '../api/v1/reserve/mise-en-place',
        FIABILITE: {SURE: 'Sûre', A_CONFIRMER: 'À confirmer', MANUELLE: 'Choisie', SANS_PRINCIPAL: 'Sans principal'},
        LIGNES: {A_VALIDER: 'À valider', VALIDEE: 'Validée', ANNULEE: 'Annulée', ECHEC: 'Échec', REPRISE: 'Échec repris'}
    },

    initComponent: function () {
        var me = this, S = testextjs.view.stockmanagement.reserve.MiseEnPlaceGrid;
        var texte = function (v) {
            return Ext.String.htmlEncode(v === null || v === undefined ? '' : String(v));
        };
        me.toutes = [];
        me.store = new Ext.data.Store({
            fields: [{name: 'ligneId', type: 'int'}, 'sourceId', 'sourceCip', 'sourceDesignation',
                {name: 'sourceActive', type: 'boolean'}, {name: 'sourceVu', type: 'int'},
                {name: 'sourceFichier', useNull: true}, 'principalId', 'principalCip', 'principalDesignation',
                {name: 'principalActif', type: 'boolean'}, 'correspondance', 'fiabilite',
                {name: 'confirme', type: 'boolean'}, {name: 'rayonVu', type: 'int'}, {name: 'reserveVu', type: 'int'},
                {name: 'reserveApres', type: 'int'}, {name: 'totalAvant', type: 'int'},
                {name: 'totalApres', type: 'int'}, 'statut', 'etat', 'dtValidation', 'validePar',
                {name: 'qte', useNull: true}, 'dtDesactivation', {name: 'sansPrincipal', type: 'boolean'},
                {name: 'pret', type: 'boolean'}, {name: 'sourcePrix', useNull: true},
                {name: 'principalPrix', useNull: true}],
            data: []
        });
        me.ignorees = new Ext.data.Store({fields: [{name: 'ligne', type: 'int'}, 'reference', 'raison'], data: []});
        me.principaux = new Ext.data.Store({
            fields: ['id', 'cip', 'designation', {name: 'actif', type: 'boolean'}, {name: 'rayon', type: 'int'},
                {name: 'reserve', type: 'int'}],
            pageSize: null,
            proxy: {type: 'ajax', url: S.BASE + '/principaux', reader: {type: 'json', root: 'data'}}
        });

        var modifiableLigne = function (r) {
            return me.modifiable && r.get('statut') === 'A_VALIDER';
        };
        var prix = function (v) {
            return v === null || v === undefined ? '' : String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
        };

        me.plugins = [Ext.create('Ext.grid.plugin.CellEditing', {
                clicksToEdit: 1, pluginId: 'mpEdition',
                listeners: {
                    beforeedit: function (ed, e) {
                        if (!modifiableLigne(e.record)) {
                            return false;
                        }
                        /*
                         * demande du 13/12 : la liste ne s'affichait plus en tapant a la 2e recherche (autre ligne, ou
                         * apres Echap) : le store est vide ici, mais la liste croyait deja avoir la reponse de la meme
                         * frappe ; la recherche est oubliee a chaque ouverture et n'est plus mise en cache
                         */
                        var combo = e.column.getEditor(e.record);
                        if (combo) {
                            combo.lastQuery = null;
                        }
                        /* la valeur affichee par la liste : le principal actuel */
                        me.principaux.loadData(e.record.get('principalId') ? [{id: e.record.get('principalId'),
                                cip: e.record.get('principalCip'), designation: e.record.get('principalDesignation'),
                                actif: e.record.get('principalActif')}] : []);
                        return true;
                    },
                    edit: function (ed, e) {
                        var v = e.value, avant = e.originalValue;
                        e.record.set('principalId', avant);
                        e.record.commit();
                        if (v && v !== avant) {
                            me.modifierLigne(e.record, {principalId: v});
                        }
                    }
                }
            })];

        me.columns = [
            {header: 'CIP<br>fiche R', dataIndex: 'sourceCip', width: 86, renderer: texte},
            {header: 'Fiche R', dataIndex: 'sourceDesignation', flex: 2, minWidth: 150, renderer: function (v, m, r) {
                    return texte(v) + (r.get('sourceActive') ? '' : ' <span class="mp-discret">(désactivée)</span>');
                }},
            {header: 'Stock<br>fiche R', dataIndex: 'sourceVu', width: 64, align: 'center'},
            {header: 'Stock<br>fichier', dataIndex: 'sourceFichier', width: 64, align: 'center',
                renderer: function (v, m, r) {
                    if (v === null || v === undefined) {
                        return '';
                    }
                    if (v !== r.get('sourceVu')) {
                        m.tdCls = 'mp-ecart';
                    }
                    return v;
                }},
            {header: 'PV<br>fiche R', dataIndex: 'sourcePrix', width: 66, align: 'right', renderer: prix,
                tooltip: 'Prix de vente de la fiche R'},
            {header: 'Produit principal', dataIndex: 'principalId', flex: 2, minWidth: 190, tdCls: 'mp-principal',
                renderer: function (v, m, r) {
                    if (!v) {
                        return modifiableLigne(r) ? '<span class="mp-a-choisir">Choisir le produit…</span>' : '';
                    }
                    return texte(r.get('principalCip') + ' · ' + r.get('principalDesignation'))
                            + (r.get('principalActif') ? '' : ' <span class="mp-discret">(désactivé)</span>');
                },
                editor: {
                    xtype: 'combo', store: me.principaux, queryMode: 'remote', queryParam: 'query', minChars: 2,
                    queryCaching: false,
                    hideTrigger: true, displayField: 'designation', valueField: 'id', forceSelection: true,
                    matchFieldWidth: false, emptyText: 'Nom ou CIP du produit principal',
                    /* le produit choisi dans la liste est enregistre tout de suite, sans quitter la cellule */
                    listeners: {select: function () {
                            Ext.defer(function () {
                                me.getPlugin('mpEdition').completeEdit();
                            }, 1);
                        }},
                    listConfig: {minWidth: 420, getInnerTpl: function () {
                            return '{cip} · {designation} <span class="mp-discret">rayon {rayon} · réserve {reserve}'
                                    + '<tpl if="!actif"> · désactivé</tpl></span>';
                        }}
                }},
            {header: 'PV<br>principal', dataIndex: 'principalPrix', width: 66, align: 'right', tooltip: 'Prix de vente du produit principal',
                renderer: function (v, m, r) {
                    if (v !== null && v !== undefined && r.get('sourcePrix') !== null && v !== r.get('sourcePrix')) {
                        m.tdCls = 'mp-ecart';
                        m.tdAttr = 'data-qtip="Prix différent de la fiche R"';
                    }
                    return prix(v);
                }},
            {header: 'Correspondance', dataIndex: 'correspondance', width: 150, renderer: texte},
            {header: 'Fiabilité', dataIndex: 'fiabilite', width: 96, renderer: function (v, m, r) {
                    var t = S.FIABILITE[v] || v || '';
                    if (v === 'A_CONFIRMER') {
                        m.tdCls = r.get('confirme') ? 'mp-confirmee' : 'mp-a-confirmer';
                        t = r.get('confirme') ? 'Confirmée' : t;
                    } else if (v === 'SANS_PRINCIPAL') {
                        m.tdCls = 'mp-a-confirmer';
                    }
                    return texte(t);
                }},
            {xtype: 'checkcolumn', header: '✓', dataIndex: 'confirme', width: 38, itemId: 'mpColConfirme',
                tooltip: 'Correspondance vérifiée',
                renderer: function (v, m, r) {
                    if (r.get('fiabilite') !== 'A_CONFIRMER') {
                        return '';
                    }
                    return Ext.grid.column.CheckColumn.prototype.renderer.apply(this, arguments);
                },
                listeners: {
                    beforecheckchange: function (c, i, coche) {
                        var r = me.store.getAt(i);
                        return !!r && r.get('fiabilite') === 'A_CONFIRMER' && modifiableLigne(r);
                    },
                    checkchange: function (c, i, coche) {
                        var r = me.store.getAt(i);
                        r.commit();
                        me.modifierLigne(r, {confirme: coche});
                    }
                }},
            {header: 'Rayon', dataIndex: 'rayonVu', width: 58, align: 'center'},
            {header: 'Réserve<br>avant', dataIndex: 'reserveVu', width: 64, align: 'center'},
            {header: 'Réserve<br>après', dataIndex: 'reserveApres', width: 64, align: 'center', tdCls: 'mp-apres'},
            {header: 'Total<br>après', dataIndex: 'totalApres', width: 64, align: 'center', renderer: function (v, m, r) {
                    return r.get('sansPrincipal') ? '' : v;
                }},
            {header: 'État', dataIndex: 'statut', flex: 2, minWidth: 170, renderer: function (v, m, r) {
                    var t = S.LIGNES[v] || v || '';
                    if (v === 'VALIDEE') {
                        t += ' : ' + r.get('qte') + ' en réserve · ' + r.get('validePar') + ' · ' + r.get('dtValidation')
                                + (r.get('dtDesactivation') ? ' · fiche R désactivée' : '');
                        m.tdCls = 'mp-validee';
                    } else if (r.get('pret')) {
                        t = 'Prête';
                    }
                    if (r.get('etat') && v !== 'VALIDEE') {
                        t += ' · ' + r.get('etat');
                        m.tdAttr = 'data-qtip="' + texte(texte(r.get('etat'))) + '"';
                    }
                    /* demande du 13/12 : principal desactive (cause du refus) : le reactiver d'ici */
                    if (modifiableLigne(r) && !r.get('sansPrincipal') && !r.get('principalActif')) {
                        return '<span class="mp-reactiver" role="button">' + (me.reactivation === r.get('ligneId')
                                ? 'Réactiver ' + texte(r.get('principalCip')) + ' ? Oui' : 'Réactiver le principal') + '</span> ' + texte(t);
                    }
                    return texte(t);
                }},
            {header: '', width: 34, align: 'center', sortable: false, menuDisabled: true,
                renderer: function (v, m, r) {
                    return modifiableLigne(r) ? '<span class="mr-retirer-ligne" data-qtip="Retirer la ligne">✕</span>'
                            : '';
                }}
        ];

        me.viewConfig = {emptyText: 'Aucune ligne.', deferEmptyText: false, markDirty: false,
            getRowClass: function (r) {
                return r.get('statut') === 'VALIDEE' ? 'mp-ligne-validee' : '';
            }};

        me.dockedItems = [{
                xtype: 'toolbar', dock: 'top', items: [
                    {xtype: 'button', itemId: 'mpRetour', text: '← Liste des MAJ', handler: function () {
                            me.retourListe();
                        }},
                    {xtype: 'tbtext', itemId: 'mpTitre', text: ''},
                    '->',
                    {xtype: 'combo', itemId: 'mpFiltre', fieldLabel: 'Afficher', labelWidth: 50, width: 210,
                        editable: false, queryMode: 'local', value: '',
                        store: [['', 'Toutes les lignes'], ['A_CONFIRMER', 'À confirmer'],
                            ['SANS_PRINCIPAL', 'Sans principal'], ['PRET', 'Prêtes'], ['VALIDEE', 'Validées'],
                            ['ECHEC', 'Échecs']],
                        listeners: {select: function () {
                                me.filtrer();
                            }}},
                    {xtype: 'button', itemId: 'mpImprimer', text: 'Imprimer', iconCls: 'printable',
                        tooltip: 'Les lignes affichées (filtre « Afficher »)', handler: function (b) {
                            me.imprimer(b);
                        }},
                    {xtype: 'button', itemId: 'mpRapport', text: 'Rapport Excel', tooltip: 'Les lignes affichées (filtre « Afficher »)',
                        handler: function () {
                            me.rapport();
                        }}
                ]
            }, {
                xtype: 'gridpanel', dock: 'bottom', itemId: 'mpIgnorees', store: me.ignorees, height: 110,
                hidden: true, columnLines: true, cls: 'mr-grille', title: '',
                columns: [
                    {header: 'Ligne du fichier', dataIndex: 'ligne', width: 100, align: 'right'},
                    {header: 'Référence', dataIndex: 'reference', width: 170, renderer: texte},
                    {header: 'Ignorée : raison', dataIndex: 'raison', flex: 1, renderer: texte}
                ]
            }, {
                xtype: 'toolbar', dock: 'bottom', itemId: 'mpBas', items: [
                    {xtype: 'tbtext', itemId: 'mpResume', text: ''},
                    {xtype: 'button', itemId: 'mpVoirIgnorees', text: '', hidden: true, handler: function (b) {
                            var g = me.down('#mpIgnorees');
                            g.setVisible(!g.isVisible());
                            b.setText((g.isVisible() ? 'Masquer' : 'Voir') + ' les ' + me.ignorees.getCount()
                                    + ' lignes ignorées');
                        }},
                    {xtype: 'tbtext', itemId: 'mpMessage', flex: 1, text: ''},
                    {xtype: 'button', itemId: 'mpDesactiver', text: 'Désactiver les fiches R', cls: 'mr-annuler',
                        hidden: true, handler: function (b) {
                            me.desactiver(b);
                        }},
                    {xtype: 'button', itemId: 'mpAbandonner', text: 'Abandonner', cls: 'mr-annuler', hidden: true,
                        handler: function (b) {
                            me.abandonner(b);
                        }},
                    {xtype: 'button', itemId: 'mpTerminer', text: 'Terminer', hidden: true, handler: function (b) {
                            me.terminer(b);
                        }},
                    {xtype: 'button', itemId: 'mpNon', text: 'Non', hidden: true, handler: function () {
                            me.abandonConfirmation();
                        }},
                    {xtype: 'button', itemId: 'mpReprendre', text: 'Reprendre les échecs', hidden: true,
                        tooltip: 'Les fiches R refusées, dans une nouvelle mise en place (stock actuel, principal'
                                + ' recherché à nouveau)', handler: function (b) {
                            me.reprendreEchecs(b);
                        }},
                    {xtype: 'button', itemId: 'mpValider', text: 'Valider les lignes prêtes', cls: 'mr-valider',
                        scale: 'medium', hidden: true, handler: function (b) {
                            me.valider(b);
                        }}
                ]
            }];

        me.listeners = {
            cellclick: function (v, td, col, r, tr, row, e) {
                if (e.getTarget('.mr-retirer-ligne')) {
                    me.retirer(r);
                } else if (e.getTarget('.mp-reactiver')) {
                    me.reactiver(r);
                }
            },
            afterrender: function (g) {
                if (window.PrestigeEntetes) {
                    PrestigeEntetes.suivre(g);
                    g.on('activate', function () {
                        Ext.defer(PrestigeEntetes.ajuster, 50, null, [g]);
                    });
                }
            }
        };

        if (!document.getElementById('mp-style')) {
            var s = document.createElement('style');
            s.id = 'mp-style';
            s.textContent = '.mp-grille .mp-discret{color:#6b7785;font-style:italic}'
                    + '.mp-grille .mp-ecart{background:#fff1e0;font-weight:bold}'
                    + '.mp-grille .mp-a-confirmer{color:#8a5a00;font-weight:bold}'
                    + '.mp-grille .mp-confirmee{color:#1b5e20}'
                    + '.mp-grille .mp-a-choisir{color:#8a5a00;text-decoration:underline;cursor:pointer}'
                    + '.mp-grille .mp-principal{cursor:pointer}'
                    + '.mp-grille .mp-apres{font-weight:bold}'
                    + '.mp-grille .mp-ligne-validee .x-grid-cell{background:#f3f8f3}'
                    + '.mp-grille .mp-validee{color:#1b5e20}'
                    + '.mp-grille .mp-reactiver{display:inline-block;padding:0 6px;border:1px solid #8a5a00;border-radius:3px;color:#8a5a00;font-weight:bold;cursor:pointer;background:#fff}'
                    + '.mp-message-erreur{color:#b42318;font-weight:bold}.mp-message-ok{color:#1b5e20;font-weight:bold}';
            document.head.appendChild(s);
        }
        me.callParent();
    },

    url: function (suffixe) {
        return testextjs.view.stockmanagement.reserve.MiseEnPlaceGrid.BASE + '/' + this.majId + (suffixe || '');
    },

    lire: function (ok, resp) {
        var r = resp && Ext.decode(resp.responseText, true);
        if (!r) {
            return {success: false, msg: 'Pas de réponse du serveur : réessayez.'};
        }
        if (!ok && r.success !== false) {
            r.success = false;
        }
        return r;
    },

    message: function (t, ok) {
        var x = this.down('#mpMessage');
        if (x) {
            x.setText(t ? '<span class="' + (ok ? 'mp-message-ok' : 'mp-message-erreur') + '">'
                    + Ext.String.htmlEncode(t) + '</span>' : '');
        }
    },

    /** Ouvre une mise en place (detail du serveur) ; « ignorees » : lignes du fichier ignorees a l'import. */
    ouvrir: function (d, ignorees) {
        var me = this;
        me.majId = d.id;
        me.ignorees.loadData(ignorees || []);
        var g = me.down('#mpIgnorees'), b = me.down('#mpVoirIgnorees');
        g.hide();
        b.setVisible(me.ignorees.getCount() > 0);
        b.setText('Voir les ' + me.ignorees.getCount() + ' lignes ignorées');
        me.message('');
        me.afficher(d);
    },

    recharger: function (apres) {
        var me = this;
        Ext.Ajax.request({
            url: me.url(), method: 'GET',
            callback: function (opt, ok, resp) {
                var r = me.lire(ok, resp);
                if (!r.success) {
                    me.message(r.msg || r.message || 'Mise en place introuvable.', false);
                    return;
                }
                me.afficher(r);
                if (apres) {
                    apres(r);
                }
            }
        });
    },

    afficher: function (d) {
        var me = this, aValider = 0, prets = 0, aConfirmer = 0, sansPrincipal = 0;
        me.modifiable = !!d.modifiable;
        me.donnees = d;
        me.toutes = d.lignes || [];
        Ext.Array.each(me.toutes, function (l) {
            if (l.statut === 'A_VALIDER') {
                aValider++;
                if (l.pret) {
                    prets++;
                } else if (l.sansPrincipal) {
                    sansPrincipal++;
                } else if (l.fiabilite === 'A_CONFIRMER' && !l.confirme) {
                    aConfirmer++;
                }
            }
        });
        me.prets = prets;
        me.filtrer();
        var etats = {EN_COURS: 'en cours', VALIDEE: 'terminée', ANNULEE: 'annulée'};
        me.down('#mpTitre').setText('<b>Mise en place de la réserve n° ' + d.id + '</b> · '
                + Ext.String.htmlEncode(d.operateur || '') + ' · ' + Ext.String.htmlEncode(d.dtCreation || '') + ' · '
                + (etats[d.statut] || Ext.String.htmlEncode(d.statut)));
        me.down('#mpResume').setText(me.toutes.length + ' fiche' + (me.toutes.length > 1 ? 's' : '') + ' R · '
                + d.validees + ' validée' + (d.validees > 1 ? 's' : '') + ' (' + d.quantite + ' en réserve) · '
                + prets + ' prête' + (prets > 1 ? 's' : '') + ' · ' + aConfirmer + ' à confirmer · '
                + sansPrincipal + ' sans principal' + (d.echecs > 0 ? ' · ' + d.echecs + ' échec' + (d.echecs > 1 ? 's' : '') : ''));
        me.abandonConfirmation();
        var valider = me.down('#mpValider');
        valider.setVisible(me.modifiable);
        valider.setDisabled(prets === 0);
        valider.setText('Valider les lignes prêtes (' + prets + ')');
        me.down('#mpTerminer').setVisible(me.modifiable);
        me.down('#mpAbandonner').setVisible(me.modifiable && aValider > 0);
        var desactiver = me.down('#mpDesactiver');
        desactiver.setVisible(d.statut !== 'ANNULEE' && d.auteur === true && d.aDesactiver > 0);
        desactiver.setText('Désactiver les fiches R (' + d.aDesactiver + ')');
        me.aDesactiver = d.aDesactiver;
        /* demande du 13/12 : les echecs d'une mise en place fermee se reprennent dans une nouvelle */
        var reprendre = me.down('#mpReprendre');
        reprendre.setVisible(!me.modifiable && d.statut !== 'EN_COURS' && d.echecs > 0);
        reprendre.setText('Reprendre les échecs (' + (d.echecs || 0) + ')');
    },

    reprendreEchecs: function (b) {
        var me = this, n = (me.donnees && me.donnees.echecs) || 0, id = me.majId;
        PrestigeConfirmation.bouton(b, 'Reprendre ' + n + ' échec' + (n > 1 ? 's' : '') + ' dans une nouvelle mise en place ?', function () {
            me.message('Reprise des échecs…', true);
            Ext.Ajax.request({
                url: '../api/v1/reserve/maj-rapides/' + id + '/reprendre-echecs', method: 'POST', jsonData: {},
                timeout: 600000,
                callback: function (opt, ok, resp) {
                    var r = me.lire(ok, resp);
                    if (!r.success) {
                        me.message(r.msg || r.message || 'Reprise refusée.', false);
                        return;
                    }
                    me.panneau.ouvrirMiseEnPlace(r.id, r.ignorees);
                }
            });
        });
    },

    filtrer: function () {
        var me = this, f = me.down('#mpFiltre') ? me.down('#mpFiltre').getValue() : '';
        var lignes = Ext.Array.filter(me.toutes || [], function (l) {
            switch (f) {
                case 'A_CONFIRMER':
                    return l.statut === 'A_VALIDER' && l.fiabilite === 'A_CONFIRMER' && !l.confirme;
                case 'SANS_PRINCIPAL':
                    return l.statut === 'A_VALIDER' && l.sansPrincipal;
                case 'PRET':
                    return l.pret;
                case 'VALIDEE':
                    return l.statut === 'VALIDEE';
                case 'ECHEC':
                    return l.statut === 'ECHEC' || l.statut === 'REPRISE';
                default:
                    return true;
            }
        });
        me.store.loadData(lignes);
    },

    modifierLigne: function (rec, corps) {
        var me = this;
        Ext.Ajax.request({
            url: me.url('/lignes/' + rec.get('ligneId')), method: 'PUT', jsonData: corps,
            callback: function (opt, ok, resp) {
                var r = me.lire(ok, resp);
                me.recharger();
                if (!r.success) {
                    me.message(r.msg || r.message || 'Modification refusée.', false);
                } else {
                    me.message('');
                }
            }
        });
    },

    retirer: function (rec) {
        var me = this;
        Ext.Ajax.request({
            url: me.url('/lignes/' + rec.get('ligneId')), method: 'DELETE',
            callback: function (opt, ok, resp) {
                var r = me.lire(ok, resp);
                me.recharger();
                me.message(r.success ? 'Ligne ' + rec.get('sourceCip') + ' retirée.' : (r.msg || r.message), r.success);
            }
        });
    },

    /** Premier clic : demande dans le bouton (« … ? Oui » + « Non ») ; second clic : l'action. */
    demander: function (b, texteQuestion) {
        var me = this;
        if (b.aConfirmer) {
            return true;
        }
        me.abandonConfirmation();
        b.aConfirmer = true;
        b.texteInitial = b.getText();
        b.addCls('mr-confirmer');
        b.setText(texteQuestion);
        me.down('#mpNon').show();
        me.minuteur = setTimeout(function () {
            if (!me.isDestroyed) {
                me.abandonConfirmation();
            }
        }, 6000);
        return false;
    },

    abandonConfirmation: function () {
        var me = this;
        clearTimeout(me.minuteur);
        Ext.Array.each(['#mpValider', '#mpDesactiver', '#mpTerminer', '#mpAbandonner'], function (id) {
            var b = me.down(id);
            if (b && b.aConfirmer) {
                b.aConfirmer = false;
                b.removeCls('mr-confirmer');
                b.setText(b.texteInitial);
            }
        });
        var non = me.down('#mpNon');
        if (non) {
            non.hide();
        }
    },

    valider: function (b) {
        var me = this;
        if (!me.prets || !me.demander(b, 'Ajouter ' + me.prets + ' fiche' + (me.prets > 1 ? 's' : '')
                + ' R à la réserve ? Oui')) {
            return;
        }
        me.abandonConfirmation();
        var ids = [];
        Ext.Array.each(me.toutes, function (l) {
            if (l.pret) {
                ids.push(l.ligneId);
            }
        });
        var fin = PrestigeChargement.occuper(b, 'Validation');
        Ext.Ajax.request({
            url: me.url('/valider'), method: 'POST', jsonData: {lignes: ids}, timeout: 600000,
            callback: function (opt, ok, resp) {
                var r = me.lire(ok, resp);
                if (r.maj && r.maj.success) {
                    me.afficher(r.maj);
                } else {
                    me.recharger();
                }
                if (r.traites === undefined) {
                    fin('Échec', false);
                    me.message(r.msg || r.message || 'Validation refusée.', false);
                    return;
                }
                fin(r.traites + ' validée' + (r.traites > 1 ? 's' : ''), r.refus === 0);
                me.message(r.traites + ' fiche' + (r.traites > 1 ? 's' : '') + ' R ajoutée' + (r.traites > 1 ? 's' : '')
                        + ' à la réserve' + (r.refus ? ', ' + r.refus + ' refusée(s) : la raison est sur la ligne.' : '.'),
                        !r.refus);
            }
        });
    },

    desactiver: function (b) {
        var me = this;
        if (!me.aDesactiver || !me.demander(b, 'Désactiver ' + me.aDesactiver + ' fiche' + (me.aDesactiver > 1 ? 's' : '')
                + ' R ? Oui')) {
            return;
        }
        me.abandonConfirmation();
        var fin = PrestigeChargement.occuper(b, 'Désactivation');
        Ext.Ajax.request({
            url: me.url('/desactiver'), method: 'POST', jsonData: {}, timeout: 600000,
            callback: function (opt, ok, resp) {
                var r = me.lire(ok, resp);
                me.recharger();
                fin(r.success ? 'Fait' : 'Partiel', !!r.success);
                var detail = Ext.Array.map(r.refusees || [], function (x) {
                    return x.cip + ' : ' + x.raison;
                }).join(' ; ');
                me.message((r.msg || r.message || '') + (detail ? ' ' + detail : ''), !!r.success);
            }
        });
    },

    terminer: function (b) {
        var me = this;
        if (!me.demander(b, 'Terminer la mise en place ? Oui')) {
            return;
        }
        me.abandonConfirmation();
        var fin = PrestigeChargement.occuper(b, 'Clôture');
        Ext.Ajax.request({
            url: '../api/v1/reserve/maj-rapides/' + me.majId + '/terminer', method: 'POST', jsonData: {},
            callback: function (opt, ok, resp) {
                var r = me.lire(ok, resp);
                if (!r.success) {
                    fin('Refusé', false);
                    me.message(r.msg || r.message || 'Clôture refusée.', false);
                    return;
                }
                fin('Terminée', true);
                if (r.supprimee) {
                    me.retourListe();
                } else {
                    me.recharger();
                }
            }
        });
    },

    /** « Abandonner » : les lignes non validees sont retirees ; sans ligne validee, la mise en place est supprimee. */
    abandonner: function (b) {
        var me = this;
        if (!me.demander(b, 'Retirer les lignes non validées et sortir ? Oui')) {
            return;
        }
        me.abandonConfirmation();
        var fin = PrestigeChargement.occuper(b, 'Abandon');
        Ext.Ajax.request({
            url: '../api/v1/reserve/maj-rapides/' + me.majId + '/abandonner', method: 'POST', jsonData: {},
            callback: function (opt, ok, resp) {
                var r = me.lire(ok, resp);
                if (!r.success) {
                    fin('Refusé', false);
                    me.message(r.msg || r.message || 'Abandon refusé.', false);
                    return;
                }
                fin('Fait', true);
                me.retourListe();
            }
        });
    },

    filtreActuel: function () {
        var f = this.down('#mpFiltre');
        return f && f.getValue() ? f.getValue() : '';
    },

    rapport: function () {
        if (this.majId) {
            window.location = this.url('/rapport') + '?filtre=' + encodeURIComponent(this.filtreActuel());
        }
    },

    /* demande du 13/12 : impression des lignes affichees (filtre) dans un nouvel onglet */
    imprimer: function () {
        if (this.majId) {
            window.open(this.url('/impression') + '?filtre=' + encodeURIComponent(this.filtreActuel()), '_blank');
        }
    },

    /*
     * demande du 13/12 : le principal desactive faisait refuser la ligne ; on le reactive par le chemin habituel
     * (fiche, stocks, codes grossiste, journal), apres la question dans le bouton, puis la ligne est relue.
     */
    reactiver: function (r) {
        var me = this, id = r.get('ligneId');
        if (me.reactivation !== id) {
            me.reactivation = id;
            me.getView().refresh();
            return;
        }
        me.reactivation = null;
        me.message('Réactivation de ' + r.get('principalCip') + '…', true);
        Ext.Ajax.request({
            url: '../api/v1/produit/enable-desactives/' + encodeURIComponent(r.get('principalId')), method: 'POST',
            callback: function (opt, ok, resp) {
                var x = me.lire(ok, resp);
                if (!x.success) {
                    me.message(x.msg || x.message || 'Réactivation refusée.', false);
                    me.getView().refresh();
                    return;
                }
                me.recharger(function () {
                    me.message(r.get('principalCip') + ' · ' + r.get('principalDesignation') + ' réactivé : la ligne peut être validée.', true);
                });
            }
        });
    },

    retourListe: function () {
        this.abandonConfirmation();
        if (this.panneau) {
            this.panneau.afficherListe();
        }
    },

    reloadGrid: function () {
        if (this.majId) {
            this.recharger();
        }
    }
});
