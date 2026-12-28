/* global Ext, PrestigeConfirmation */

/*
 * Suite du plan du 27/12, point 6 : onglet « Constats » de « Livré non facturé ». A gauche les constats, a droite la
 * saisie : grossiste, date de transmission, livreur, BL (facultatif), produits par scan, code ou nom, quantite et motif.
 * Trace a remettre au grossiste (PDF) : ni le stock ni les montants ne bougent. Messages dans l'ecran, aucune fenetre.
 * Demande du 28/12, point 5 : colonne « Retourné » (enregistree aussitot) et etat En attente / Envoyé, avec son filtre.
 */
Ext.define('testextjs.view.commandemanagement.ConstatsLivraison', {
    extend: 'Ext.panel.Panel',
    xtype: 'constatslivraison',
    itemId: 'lnfConstats',
    title: 'Constats',
    layout: 'border',
    /** Fonction donnant {grossisteId, query}, les filtres du haut de l'ecran. */
    filtres: null,

    initComponent: function () {
        var me = this, e = function (v) {
            return Ext.String.htmlEncode(v === null || v === undefined ? '' : String(v));
        };
        me.liste = Ext.create('Ext.data.Store', {
            fields: ['id', 'numero', 'grossiste', 'transmisLe', 'livreur', 'bl', {name: 'produits', type: 'int'},
                {name: 'boites', type: 'int'}, 'auteur', 'creeLe', 'annule', 'modifie', {name: 'retournees', type: 'int'}, 'etat'], pageSize: 20,
            proxy: {type: 'ajax', url: '../api/v1/livre-non-facture/constats', timeout: 60000,
                reader: {type: 'json', root: 'data', totalProperty: 'total'}},
            listeners: {beforeload: function (st) {
                    var f = me.down('#lnfcEtat');
                    st.getProxy().extraParams = Ext.apply({etat: f ? f.getValue() : ''}, me.filtres ? me.filtres() : {});
                }}
        });
        me.motifs = Ext.create('Ext.data.Store', {fields: ['id', 'libelle']});
        me.grossistes = Ext.create('Ext.data.Store', {fields: ['id', 'libelle']});
        me.produits = Ext.create('Ext.data.Store', {fields: ['id', 'cip', 'nom'],
            proxy: {type: 'ajax', url: '../api/v1/livre-non-facture/constats/produits', enablePaging: false,
                reader: {type: 'json', root: 'data'}}});
        me.lignes = Ext.create('Ext.data.Store', {
            fields: ['produitId', 'cip', 'nom', {name: 'quantite', type: 'int'}, 'motif', 'ligneId', {name: 'retourne', type: 'int'}, 'retourInfo'],
            listeners: {datachanged: me.majBoutons, update: me.majBoutons, scope: me}
        });
        Ext.apply(me, {items: [
                {xtype: 'grid', region: 'center', itemId: 'lnfcListe', store: me.liste, columnLines: true, minWidth: 300,
                    viewConfig: {emptyText: '<div style="padding:12px">Aucun constat.</div>', deferEmptyText: true,
                        getRowClass: function (r) {
                            return r.get('annule') ? 'lnfc-annule' : '';
                        }},
                    columns: [
                        {text: 'Constat', dataIndex: 'numero', width: 84, renderer: function (v, m, r) {
                                m.tdAttr = 'data-qtip="' + e(e(r.get('annule') || r.get('modifie') || 'Créé le ' + r.get('creeLe') + ' par ' + r.get('auteur'))) + '"';
                                return r.get('annule') ? '<s>' + e(v) + '</s>' : e(v);
                            }},
                        {text: 'Transmis le', dataIndex: 'transmisLe', width: 82, renderer: e},
                        {text: 'Grossiste', dataIndex: 'grossiste', flex: 2, minWidth: 90, renderer: e},
                        {text: 'BL', dataIndex: 'bl', flex: 1, minWidth: 60, renderer: e},
                        {text: 'Produits', dataIndex: 'produits', width: 62, align: 'right'},
                        {text: 'Boîtes', dataIndex: 'boites', width: 56, align: 'right'},
                        {text: 'État', dataIndex: 'etat', width: 92, sortable: false, renderer: function (v, m, r) {
                                m.tdAttr = 'data-qtip="' + r.get('retournees') + ' boîte(s) retournée(s) sur ' + r.get('boites') + '"';
                                return v === 'ANNULE' ? 'Annulé' : v === 'ENVOYE' ? '<span style="color:#15803d;font-weight:600">Envoyé</span>'
                                        : '<span style="color:#b45309;font-weight:600">En attente' + (r.get('retournees') ? ' ' + r.get('retournees') + '/' + r.get('boites') : '') + '</span>';
                            }}],
                    listeners: {selectionchange: function (sm, s) {
                            if (s.length) {
                                me.ouvrir(s[0].get('id'));
                            }
                        }},
                    dockedItems: [{xtype: 'toolbar', dock: 'top', items: [{xtype: 'combobox', itemId: 'lnfcEtat', fieldLabel: 'Retour au grossiste', labelWidth: 115, width: 250,
                                    queryMode: 'local', editable: false, value: '', store: [['', 'Tous'], ['EN_ATTENTE', 'En attente'], ['ENVOYE', 'Envoyés']],
                                    listeners: {select: function () {
                                            me.charger();
                                        }}}]},
                        {xtype: 'pagingtoolbar', dock: 'bottom', store: me.liste, displayInfo: false}]},
                {xtype: 'panel', region: 'east', itemId: 'lnfcSaisie', split: true, width: '58%', minWidth: 480, border: true,
                    title: 'Nouveau constat', layout: {type: 'vbox', align: 'stretch'},
                    items: [
                        {xtype: 'container', layout: 'hbox', margin: '6 8 0 8', items: [
                                {xtype: 'combobox', itemId: 'lnfcGrossiste', fieldLabel: 'Grossiste', labelWidth: 65, flex: 3, store: me.grossistes,
                                    valueField: 'id', displayField: 'libelle', queryMode: 'local', forceSelection: true, anyMatch: true, typeAhead: false,
                                    listConfig: {getInnerTpl: function () {
                                            return '{libelle:htmlEncode}';
                                        }}},
                                {xtype: 'datefield', itemId: 'lnfcDate', fieldLabel: 'Transmis le', labelWidth: 75, width: 190, margin: '0 0 0 10',
                                    format: 'd/m/Y', maxValue: new Date(), value: new Date()}]},
                        {xtype: 'container', layout: 'hbox', margin: '6 8 0 8', items: [
                                {xtype: 'textfield', itemId: 'lnfcLivreur', fieldLabel: 'Livreur', labelWidth: 65, flex: 3, maxLength: 80, enforceMaxLength: true},
                                {xtype: 'textfield', itemId: 'lnfcBl', fieldLabel: 'N° BL', labelWidth: 75, width: 190, margin: '0 0 0 10', maxLength: 40,
                                    enforceMaxLength: true, emptyText: 'Facultatif'}]},
                        {xtype: 'textfield', itemId: 'lnfcCommentaire', fieldLabel: 'Observation', labelWidth: 65, margin: '6 8 0 8', maxLength: 500, enforceMaxLength: true},
                        {xtype: 'combobox', itemId: 'lnfcProduit', margin: '6 8 6 8', emptyText: 'Ajouter un produit : scannez, ou tapez un code ou un nom, puis Entrée',
                            store: me.produits, valueField: 'id', displayField: 'nom', queryMode: 'remote', queryParam: 'query', minChars: 3, queryDelay: 350,
                            hideTrigger: true, enableKeyEvents: true, typeAhead: false,
                            listConfig: {emptyText: 'Aucun produit', getInnerTpl: function () {
                                    return '<b>{cip:htmlEncode}</b> {nom:htmlEncode}';
                                }},
                            listeners: {
                                select: function (c, recs) {
                                    me.ajouter([].concat(recs)[0].data);
                                },
                                specialkey: function (c, ev) {
                                    if (ev.getKey() === ev.ENTER && !(c.isExpanded && c.picker && c.picker.highlightedItem)) {
                                        ev.stopEvent();
                                        me.chercher(c.getRawValue());
                                    }
                                }}},
                        {xtype: 'grid', itemId: 'lnfcLignes', flex: 1, store: me.lignes, columnLines: true,
                            plugins: [Ext.create('Ext.grid.plugin.CellEditing', {clicksToEdit: 1})],
                            viewConfig: {emptyText: '<div style="padding:10px">Aucun produit.</div>', deferEmptyText: false},
                            columns: [
                                {text: 'Code', dataIndex: 'cip', width: 75, renderer: e},
                                {text: 'Désignation', dataIndex: 'nom', flex: 1, renderer: e},
                                {text: 'Quantité', dataIndex: 'quantite', width: 70, align: 'right',
                                    editor: {xtype: 'numberfield', minValue: 1, maxValue: 99999, allowDecimals: false, allowBlank: false, hideTrigger: true, selectOnFocus: true},
                                    renderer: function (v, m) {
                                        m.style = 'background:#fffbe6;cursor:text';
                                        return v;
                                    }},
                                {text: 'Retourné', dataIndex: 'retourne', width: 72, align: 'right', tooltip: 'Boîtes déjà retournées au grossiste : enregistré aussitôt',
                                    editor: {xtype: 'numberfield', minValue: 0, maxValue: 99999, allowDecimals: false, allowBlank: false, hideTrigger: true, selectOnFocus: true},
                                    renderer: function (v, m, r) {
                                        if (!r.get('ligneId')) {
                                            m.tdAttr = 'data-qtip="Enregistrez d\'abord le constat"';
                                            return '<span style="color:#9ca3af">–</span>';
                                        }
                                        m.tdAttr = 'data-qtip="' + e(e(r.get('retourInfo') || 'Pas encore retourné')) + '"';
                                        m.style = (me.verrou ? '' : 'background:#fffbe6;cursor:text;') + 'font-weight:600;color:' + (v >= r.get('quantite') ? '#15803d' : '#b45309');
                                        return v;
                                    }},
                                {text: 'Motif', dataIndex: 'motif', width: 170,
                                    editor: {xtype: 'combobox', store: me.motifs, valueField: 'id', displayField: 'libelle', queryMode: 'local', editable: false, allowBlank: false},
                                    renderer: function (v, m) {
                                        m.style = 'background:#fffbe6;cursor:pointer';
                                        var r = me.motifs.getById(v);
                                        return r ? e(r.get('libelle')) : '<span style="color:#b91c1c">À choisir</span>';
                                    }},
                                {xtype: 'actioncolumn', width: 32, align: 'center', items: [{icon: 'resources/images/icons/fam/delete.png', tooltip: 'Retirer ce produit',
                                            getClass: function () {
                                                return me.verrou ? 'x-hide-display' : '';
                                            },
                                            handler: function (vue, i, j, item, ev, rec) {
                                                if (!me.envoi && !me.verrou) {
                                                    me.lignes.remove(rec);
                                                }
                                            }}]}],
                            listeners: {beforeedit: function (ed, c) {
                                    if (me.verrou || me.envoi) {
                                        return false;
                                    }
                                    if (c.field !== 'retourne') {
                                        return true;
                                    }
                                    return !!c.record.get('ligneId') && me.sansCorrection();
                                }, edit: function (ed, c) {
                                    if (c.field === 'retourne' && c.value !== c.originalValue) {
                                        me.marquer({ligneId: c.record.get('ligneId'), quantite: c.value}, function () {
                                            c.record.set('retourne', c.originalValue);
                                            c.record.commit();
                                        });
                                    }
                                }}}],
                    dockedItems: [
                        {xtype: 'toolbar', dock: 'bottom', enableOverflow: false, items: [
                                {xtype: 'button', itemId: 'lnfcEnregistrer', text: 'Enregistrer', cls: 'ordo-btn-primaire', handler: function () {
                                        me.enregistrer();
                                    }},
                                {xtype: 'button', itemId: 'lnfcImprimer', text: 'Imprimer', cls: 'ordo-btn', disabled: true, tooltip: 'PDF à remettre au grossiste', handler: function (b) {
                                        me.imprimer(b);
                                    }},
                                {xtype: 'button', itemId: 'lnfcRetourne', text: 'Tout retourné', cls: 'ordo-btn', disabled: true,
                                    tooltip: 'Tous les produits de ce constat ont été retournés au grossiste', handler: function (b) {
                                        if (me.sansCorrection()) {
                                            PrestigeConfirmation.bouton(b, 'Confirmer le retour ?', function () {
                                                me.marquer({tout: true, version: me.constat.version});
                                            });
                                        }
                                    }},
                                {xtype: 'button', itemId: 'lnfcAnnuler', text: 'Annuler le constat', cls: 'ordo-btn', disabled: true, handler: function (b) {
                                        me.annuler(b);
                                    }},
                                '->', {xtype: 'button', itemId: 'lnfcNouveau', text: 'Nouveau', cls: 'ordo-btn', handler: function () {
                                        me.nouveau();
                                    }}]},
                        {xtype: 'toolbar', dock: 'bottom', items: [{xtype: 'component', itemId: 'lnfcRetour', minHeight: 18, html: ''}]}]}
            ]});
        me.callParent(arguments);
        me.vierge();
        me.demander('constats/listes', 'GET', null, function (o) {
            me.grossistes.loadData(o.grossistes || []);
            me.motifs.loadData(o.motifs || []);
            /* listes arrivees apres un pre-remplissage : libelles rafraichis */
            me.down('#lnfcGrossiste').setValue(me.down('#lnfcGrossiste').getValue());
            me.down('#lnfcLignes').getView().refresh();
        });
    },

    charger: function () {
        this.liste.loadPage(1);
    },

    dire: function (texte, ok) {
        this.down('#lnfcRetour').update('<span style="color:' + (ok ? '#15803d' : '#b91c1c') + '">' + Ext.String.htmlEncode(texte || '') + '</span>');
    },

    /** Identifiant tire ici : un envoi repete apres une reponse perdue ne cree pas un second constat. */
    identifiant: function () {
        return 'cl-' + Ext.Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 8);
    },

    /* chaque saisie a son numero : une reponse demandee par une saisie precedente est ignoree */
    saisie: 0,
    recherches: 0,
    nouvelleSaisie: function () {
        this.recherches = 0;
        return ++this.saisie;
    },

    vierge: function () {
        var me = this;
        me.nouvelleSaisie();
        me.constat = {id: me.identifiant(), version: 0};
        me.enregistre = false;
        me.verrou = false;
        me.down('#lnfcSaisie').setTitle('Nouveau constat');
        me.down('#lnfcGrossiste').setValue(null);
        me.down('#lnfcDate').setValue(new Date());
        me.down('#lnfcLivreur').setValue('');
        me.down('#lnfcBl').setValue('');
        me.down('#lnfcCommentaire').setValue('');
        me.down('#lnfcProduit').setRawValue('');
        me.lignes.removeAll();
        me.dire('', true);
        me.majBoutons();
    },

    nouveau: function () {
        if (this.envoi) {
            return;
        }
        this.down('#lnfcListe').getSelectionModel().deselectAll();
        this.vierge();
        this.down('#lnfcGrossiste').focus(false, 50);
    },

    /** Depuis « À régulariser » : lignes cochees d'un meme grossiste. */
    preparer: function (grossisteId, bl, lignes) {
        var me = this;
        if (me.envoi) {
            me.dire('Enregistrement en cours : recommencez dans un instant.', false);
            return;
        }
        me.nouveau();
        me.down('#lnfcGrossiste').setValue(grossisteId);
        me.down('#lnfcBl').setValue(bl || '');
        me.lignes.loadData(lignes);
        me.majBoutons();
        me.dire('Vérifiez les quantités et le livreur, puis enregistrez.', true);
    },

    majBoutons: function () {
        var me = this;
        if (!me.rendered && !me.down('#lnfcEnregistrer')) {
            return;
        }
        me.down('#lnfcEnregistrer').setDisabled(!!(me.envoi || me.verrou || !me.lignes.getCount()));
        /* pendant un envoi, la saisie attend la reponse : elle ne peut pas se rattacher a un autre constat */
        me.down('#lnfcNouveau').setDisabled(!!me.envoi);
        me.down('#lnfcImprimer').setDisabled(!!(me.envoi || !me.enregistre));
        me.down('#lnfcAnnuler').setDisabled(!!(me.envoi || !me.enregistre || me.verrou));
        me.down('#lnfcRetourne').setDisabled(!!(me.envoi || !me.enregistre || me.verrou || !me.resteARetourner()));
        Ext.each(['Grossiste', 'Date', 'Livreur', 'Bl', 'Commentaire', 'Produit'], function (n) {
            me.down('#lnfc' + n).setReadOnly(!!(me.verrou || me.envoi));
        });
    },

    ouvrir: function (id) {
        var me = this;
        if (me.envoi) {
            return;
        }
        if (me.recherches > 0) {
            me.dire('Produit en cours de recherche : ouvrez le constat dans un instant.', false);
            return;
        }
        var demande = me.nouvelleSaisie();
        me.demander('constats/' + encodeURIComponent(id), 'GET', null, function (o) {
            if (demande !== me.saisie || me.envoi) {
                return;
            }
            var c = o.data;
            me.vierge();
            me.constat = {id: c.id, version: c.version};
            me.enregistre = true;
            me.verrou = !!c.annule;
            me.down('#lnfcSaisie').setTitle('Constat ' + Ext.String.htmlEncode(c.numero));
            if (!me.grossistes.getById(c.grossisteId)) {
                me.grossistes.add({id: c.grossisteId, libelle: c.grossiste});
            }
            me.down('#lnfcGrossiste').setValue(c.grossisteId);
            me.down('#lnfcDate').setValue(Ext.Date.parse(c.transmisIso, 'Y-m-d'));
            me.down('#lnfcLivreur').setValue(c.livreur);
            me.down('#lnfcBl').setValue(c.bl);
            me.down('#lnfcCommentaire').setValue(c.commentaire);
            me.lireLignes(c.lignes);
            me.dire(c.annule || c.modifie || 'Créé le ' + c.creeLe + ' par ' + c.auteur, !c.annule);
        });
    },

    /** Scan ou code complet puis Entree : ajoute aussitot si un seul produit repond, sinon montre la liste. */
    chercher: function (saisie) {
        var me = this, c = me.down('#lnfcProduit'), r = Ext.String.trim(saisie || '');
        if (r.length < 2 || me.verrou || me.envoi) {
            return;
        }
        var demande = me.saisie;
        me.recherches++;
        me.demander('constats/produits?' + Ext.Object.toQueryString({query: r}), 'GET', null, function (o) {
            if (demande !== me.saisie) {
                return;
            }
            me.recherches--;
            if (me.envoi || me.verrou) {
                return;
            }
            if (o.data.length === 1) {
                me.ajouter(o.data[0]);
            } else if (!o.data.length) {
                me.dire('Aucun produit pour « ' + r + ' ».', false);
                c.focus(true, 20);
            } else {
                me.produits.loadData(o.data);
                c.focus();
                c.expand();
            }
        }, function () {
            if (demande === me.saisie) {
                me.recherches--;
            }
        });
    },

    /** Deja dans la liste avec le meme motif : une boite de plus. */
    ajouter: function (p) {
        var me = this, c = me.down('#lnfcProduit'), dernier = me.lignes.getCount() ? me.lignes.last().get('motif') : 'LIVRE_NON_FACTURE';
        var i = me.lignes.findBy(function (r) {
            return r.get('produitId') === p.id && r.get('motif') === dernier;
        });
        if (i >= 0) {
            me.lignes.getAt(i).set('quantite', me.lignes.getAt(i).get('quantite') + 1);
            me.lignes.getAt(i).commit();
        } else {
            me.lignes.add({produitId: p.id, cip: p.cip, nom: p.nom, quantite: 1, motif: dernier});
        }
        c.collapse();
        c.clearValue();
        c.setRawValue('');
        c.lastQuery = null;
        me.dire(p.nom + ' ajouté.', true);
        me.majBoutons();
        Ext.defer(c.focus, 20, c);
    },

    enregistrer: function () {
        var me = this, date = me.down('#lnfcDate'), g = me.down('#lnfcGrossiste');
        if (me.recherches > 0) {
            me.dire('Produit en cours de recherche : enregistrez dans un instant.', false);
            return;
        }
        if (!g.getValue()) {
            me.dire('Choisissez le grossiste.', false);
            g.focus();
            return;
        }
        if (!date.getValue() || !date.isValid()) {
            me.dire('Date de transmission absente, invalide ou dans le futur.', false);
            date.focus();
            return;
        }
        /* une ouverture encore en route ne remplacera pas le constat enregistre */
        me.nouvelleSaisie();
        me.demander('constats', 'POST', {id: me.constat.id, version: me.constat.version, grossisteId: g.getValue(),
            transmisLe: Ext.Date.format(date.getValue(), 'Y-m-d'), livreur: me.down('#lnfcLivreur').getValue(), bl: me.down('#lnfcBl').getValue(),
            commentaire: me.down('#lnfcCommentaire').getValue(),
            lignes: Ext.Array.map(me.lignes.getRange(), function (r) {
                return {produitId: r.get('produitId'), quantite: r.get('quantite'), motif: r.get('motif')};
            })}, function (o) {
            me.constat = {id: o.id, version: o.version};
            me.enregistre = true;
            me.lireLignes(o.lignes);
            me.down('#lnfcSaisie').setTitle('Constat ' + Ext.String.htmlEncode(o.numero));
            me.dire('Constat ' + o.numero + ' enregistré. Vous pouvez l\'imprimer.', true);
            me.charger();
        });
    },

    /** Lignes venues du serveur : gardees pour savoir si l'ecran porte une correction pas encore enregistree. */
    lireLignes: function (lignes) {
        this.lignes.loadData(lignes);
        this.lues = this.photo();
        this.majBoutons();
    },

    photo: function () {
        return Ext.encode(Ext.Array.map(this.lignes.getRange(), function (r) {
            return [r.get('produitId'), r.get('quantite'), r.get('motif')];
        }));
    },

    resteARetourner: function () {
        return this.lignes.findBy(function (r) {
            return r.get('ligneId') && r.get('retourne') < r.get('quantite');
        }) >= 0;
    },

    /** Le retour se marque sur les lignes enregistrees : une correction en cours s'enregistre d'abord. */
    sansCorrection: function () {
        if (this.photo() === this.lues) {
            return true;
        }
        this.dire('Enregistrez d\'abord la correction du constat, puis marquez le retour.', false);
        return false;
    },

    marquer: function (corps, echec) {
        var me = this;
        me.demander('constats/' + encodeURIComponent(me.constat.id) + '/retours', 'POST', corps, function (o) {
            me.lireLignes(o.lignes);
            me.dire(o.etat === 'ENVOYE' ? 'Tout est retourné : constat « Envoyé ».' : 'Retour enregistré, constat « En attente » du reste.', true);
            me.liste.load();
        }, echec);
    },

    imprimer: function () {
        var me = this, w = window.open('', '_blank');
        if (!w) {
            me.dire('Autorisez l\'ouverture des onglets pour ce site.', false);
            return;
        }
        w.document.write('<p style="font:14px Arial,sans-serif;padding:20px">Édition en cours…</p>');
        me.demander('constats/' + encodeURIComponent(me.constat.id) + '/pdf', 'GET', null, function (o) {
            w.location = '..' + o.url;
        }, function () {
            w.close();
        });
    },

    annuler: function (b) {
        var me = this;
        PrestigeConfirmation.bouton(b, 'Confirmer l\'annulation ?', function () {
            me.demander('constats/' + encodeURIComponent(me.constat.id) + '/annuler', 'POST', {version: me.constat.version}, function () {
                me.charger();
                me.ouvrir(me.constat.id);
            });
        });
    },

    demander: function (chemin, methode, corps, apres, echec) {
        var me = this, ecrit = methode === 'POST';
        if (ecrit && me.envoi) {
            return;
        }
        if (ecrit) {
            me.envoi = true;
            me.majBoutons();
            me.dire('En cours…', true);
        }
        Ext.Ajax.request(Ext.apply({
            url: '../api/v1/livre-non-facture/' + chemin, method: methode, timeout: 60000,
            callback: function (opts, ok, rep) {
                if (me.isDestroyed) {
                    return;
                }
                if (ecrit) {
                    me.envoi = false;
                }
                var o = Ext.decode(rep && rep.responseText || '', true) || {};
                if (o.success === true) {
                    apres(o);
                } else {
                    me.dire(o.msg || 'Le serveur n\'a pas répondu. Réessayez.', false);
                    if (echec) {
                        echec();
                    }
                }
                me.majBoutons();
            }
        }, corps ? {jsonData: corps} : {}));
    }
});
