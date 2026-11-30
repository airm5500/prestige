/* global Ext, testextjs */

/*
 * Point 3 : chiffre d'affaires par zone geographique / famille d'articles, comparaison de periodes.
 * La reponse du serveur decrit les tranches (colonnes) ; le controleur reconstruit la grille et la
 * courbe a chaque recherche.
 */
Ext.define('testextjs.controller.CaZoneGeoCtr', {
    extend: 'Ext.app.Controller',
    views: ['testextjs.view.cazonegeo.CaZoneGeoManager'],

    // Nombre maximum de lignes tracees sur la courbe (les plus fortes), en plus du total.
    courbesMax: 8,

    refs: [
        {ref: 'ecran', selector: 'cazonegeomanager'},
        {ref: 'grille', selector: 'cazonegeomanager #grille'},
        {ref: 'ongletGammesLabos', selector: 'cazonegeomanager #ongletGammesLabos'},
        {ref: 'grilleGammes', selector: 'cazonegeomanager #grilleGammes'},
        {ref: 'grilleLaboratoires', selector: 'cazonegeomanager #grilleLaboratoires'},
        {ref: 'gammeFiltre', selector: 'cazonegeomanager #gammeFiltre'},
        {ref: 'laboratoireFiltre', selector: 'cazonegeomanager #laboratoireFiltre'},
        {ref: 'panneauCourbe', selector: 'cazonegeomanager #panneauCourbe'},
        {ref: 'typePeriode', selector: 'cazonegeomanager #typePeriode'},
        {ref: 'dtStart', selector: 'cazonegeomanager #dtStart'},
        {ref: 'dtEnd', selector: 'cazonegeomanager #dtEnd'},
        {ref: 'zone', selector: 'cazonegeomanager #zone'},
        {ref: 'famille', selector: 'cazonegeomanager #famille'},
        {ref: 'filtres', selector: 'cazonegeomanager #filtres'},
        {ref: 'regroupement', selector: 'cazonegeomanager #regroupement'},
        {ref: 'periodeTexte', selector: 'cazonegeomanager #periodeTexte'},
        {ref: 'totalTexte', selector: 'cazonegeomanager #totalTexte'},
        {ref: 'evolutionTexte', selector: 'cazonegeomanager #evolutionTexte'}
    ],

    init: function () {
        this.control({
            'cazonegeomanager': {
                afterrender: this.onAffichage
            },
            'cazonegeomanager #typePeriode': {
                select: this.onTypePeriode
            },
            'cazonegeomanager #btnRechercher': {
                click: this.rechercher
            },
            'cazonegeomanager #btnExcel': {
                click: this.exporterExcel
            },
            'cazonegeomanager #btnPdf': {
                click: this.imprimerPdf
            },
            'cazonegeomanager #zone': {
                select: this.rechercher
            },
            'cazonegeomanager #famille': {
                select: this.rechercher
            },
            /* 13/10 : filtre multiple - la recherche repart quand le choix change */
            'cazonegeomanager #filtres': {
                change: this.rechercher
            },
            'cazonegeomanager #regroupement': {
                select: this.rechercher
            },
            'cazonegeomanager #ongletGammesLabos': {
                activate: this.chargerGammesLabos
            },
            'cazonegeomanager #grilleGammes': {
                activate: this.chargerGammesLabos
            },
            'cazonegeomanager #grilleLaboratoires': {
                activate: this.chargerGammesLabos
            },
            'cazonegeomanager #gammeFiltre': {
                select: this.chargerGammesLabos
            },
            'cazonegeomanager #laboratoireFiltre': {
                select: this.chargerGammesLabos
            },
            'cazonegeomanager #effacerFiltresGammesLabos': {
                click: this.effacerFiltresGammesLabos
            }
        });
    },

    /* Retours du 12/09 (point 9) : la grille active de l'onglet « Gammes / Laboratoires », ou null quand un autre
       onglet est ouvert. Les exports suivent cette grille quand elle est visible. */
    grilleGammesLabosActive: function () {
        const ecran = this.getEcran();
        const onglet = this.getOngletGammesLabos();
        if (!ecran || !onglet || ecran.getActiveTab() !== onglet) {
            return null;
        }
        return onglet.getActiveTab();
    },

    effacerFiltresGammesLabos: function () {
        const me = this;
        Ext.each([me.getGammeFiltre(), me.getLaboratoireFiltre()], function (c) {
            if (c) {
                c.clearValue();
            }
        });
        me.chargerGammesLabos();
    },

    regroupementActif: function () {
        const grille = this.grilleGammesLabosActive();
        return grille ? grille.regroupement : this.getRegroupement().getValue();
    },

    /* Charge la grille active de l'onglet, avec les filtres de la barre d'outils. Une meme demande (memes filtres)
       n'est pas rejouee tant que la recherche principale n'a pas change. */
    chargerGammesLabos: function () {
        const me = this;
        // « activate » arrive au milieu de la mise en page de l'onglet : on laisse ExtJS la terminer avant de poser
        // le masque de chargement et de reconfigurer la grille.
        if (!me.chargementDiffere) {
            me.chargementDiffere = true;
            Ext.defer(function () {
                me.chargementDiffere = false;
                me.chargerGammesLabosMaintenant();
            }, 60);
        }
    },

    chargerGammesLabosMaintenant: function () {
        const me = this;
        const grille = me.grilleGammesLabosActive();
        if (!grille || !grille.rendered) {
            return;
        }
        const params = Ext.apply(me.parametres(), {regroupement: grille.regroupement});
        const signature = Ext.JSON.encode(params);
        if (grille.signatureChargee === signature) {
            return;
        }
        grille.setLoading('Calcul en cours...');
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/ca-zone-geo',
            params: params,
            timeout: 600000,
            callback: function (opts, success, response) {
                if (grille.isDestroyed) {
                    return;
                }
                grille.setLoading(false);
                let json = {};
                try {
                    json = Ext.decode(response.responseText);
                } catch (e) {
                }
                if (!success || !json.success) {
                    Ext.Msg.alert('Message', json.msg || 'Le calcul du chiffre d\'affaires a échoué');
                    return;
                }
                grille.signatureChargee = signature;
                me.construireGrille(json, grille, grille.regroupement);
            }
        });
    },

    onAffichage: function () {
        this.rechercher();
    },

    onTypePeriode: function (combo) {
        const libre = combo.getValue() === 'LIBRE';
        /* demande du 29/11 : le selecteur de periode unique remplace les deux champs (masques), quand il est pose */
        const champ = this.getDtEnd().champPeriode;
        if (champ) {
            champ.setVisible(libre);
        } else {
            this.getDtStart().setVisible(libre);
            this.getDtEnd().setVisible(libre);
        }
        this.rechercher();
    },

    parametres: function () {
        const me = this;
        const p = {
            typePeriode: me.getTypePeriode().getValue(),
            regroupement: me.regroupementActif(),
            /* 13/10 : rayons / familles / grossistes coches (identifiants separes par des virgules) */
            zoneId: me.getFiltres() ? me.getFiltres().getParam('rayon') : (me.getZone().getValue() || ''),
            familleId: me.getFiltres() ? me.getFiltres().getParam('famille') : (me.getFamille().getValue() || ''),
            grossisteId: me.getFiltres() ? me.getFiltres().getParam('grossiste') : '',
            // filtres de l'onglet Gammes / Laboratoires (retours du 12/09)
            gammeId: (me.getGammeFiltre() && me.getGammeFiltre().getValue()) || '',
            laboratoireId: (me.getLaboratoireFiltre() && me.getLaboratoireFiltre().getValue()) || ''
        };
        if (p.typePeriode === 'LIBRE') {
            p.dtStart = me.getDtStart().getSubmitValue();
            p.dtEnd = me.getDtEnd().getSubmitValue();
        }
        return p;
    },

    rechercher: function () {
        const me = this;
        const ecran = me.getEcran();
        if (!ecran) {
            return;
        }
        ecran.setLoading('Calcul en cours...');
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/ca-zone-geo',
            params: me.parametres(),
            timeout: 600000,
            callback: function (opts, success, response) {
                ecran.setLoading(false);
                let json = {};
                try {
                    json = Ext.decode(response.responseText);
                } catch (e) {
                }
                if (!success || !json.success) {
                    Ext.Msg.alert('Message', json.msg || 'Le calcul du chiffre d\'affaires a échoué');
                    return;
                }
                // Un controleur ExtJS est global : ses « refs » ne designent un composant que tant
                // que l'ecran est ouvert. Une reponse qui arrive apres la fermeture trouverait des
                // refs vides. Ne rien faire est la bonne reponse -- plus personne ne regarde ce
                // resultat -- et cela evite une erreur de console qui finirait par masquer les vraies.
                if (!me.getRegroupement()) {
                    return;
                }
                me.derniereReponse = json;
                me.construireGrille(json);
                me.construireCourbe(json);
                me.afficherTotaux(json);
                Ext.each([me.getGrilleGammes(), me.getGrilleLaboratoires()], function (g) {
                    if (g) {
                        g.signatureChargee = null;
                    }
                });
                me.chargerGammesLabos();
            }
        });
    },

    formatMontant: function (v) {
        return Ext.util.Format.number(v || 0, '0,000');
    },

    /* Marge : verte quand elle rapporte, rouge quand la vente se fait a perte. Un montant negatif
     * noyé au milieu d'une colonne de montants positifs ne se remarque pas. */
    formatMarge: function (v) {
        const valeur = v || 0;
        const couleur = valeur > 0 ? '#1e7e34' : (valeur < 0 ? '#c0392b' : '#7f8c8d');
        return '<span style="color:' + couleur + ';font-weight:bold;">'
                + Ext.util.Format.number(valeur, '0,000') + '</span>';
    },

    formatPourcentageMarge: function (v) {
        if (v === null || v === undefined || v === '') {
            return '<span style="color:#999;">-</span>';
        }
        const couleur = v > 0 ? '#1e7e34' : (v < 0 ? '#c0392b' : '#7f8c8d');
        return '<span style="color:' + couleur + ';font-weight:bold;">'
                + Ext.util.Format.number(v, '0.0') + ' %</span>';
    },

    /**
     * Detail d'une ligne : les produits qui composent son montant (point 19).
     *
     * Les criteres de l'analyse en cours sont transmis tels quels, complétés par la zone et la
     * famille de la ligne : impression, export et inventaire portent ainsi tous sur le meme
     * perimetre que ce que la fenetre affiche.
     */
    parametresDetail: function (enregistrement) {
        const p = this.parametres();
        /* Chaine vide et absence ne disent pas la meme chose au serveur : la chaine vide designe
         * « sans zone » ou « sans famille », qui est une ligne comme une autre ; l'absence signifie
         * que la ligne n'est pas regroupee sur ce critere. */
        const regroupement = p.regroupement;
        if (regroupement === 'GAMME') {
            // ligne de l'onglet Gammes / Laboratoires (retours du 12/09) : la gamme de la ligne, « sans gamme » = vide
            p.ligneGammeId = enregistrement.get('gammeId') || '';
        } else if (regroupement === 'LABORATOIRE') {
            p.ligneLaboratoireId = enregistrement.get('laboratoireId') || '';
        } else {
            if (regroupement !== 'FAMILLE') {
                p.ligneZoneId = enregistrement.get('zoneId') || '';
            }
            if (regroupement !== 'ZONE') {
                p.ligneFamilleId = enregistrement.get('familleId') || '';
            }
        }
        p.libelle = enregistrement.get('libelle') || '';
        return p;
    },

    ouvrirDetailLigne: function (enregistrement) {
        const me = this;
        if (!enregistrement) {
            return;
        }
        const parametres = me.parametresDetail(enregistrement);
        const store = Ext.create('Ext.data.Store', {
            fields: ['produitId', 'cip', 'designation', {name: 'prixAchat', type: 'number'},
                {name: 'prixVente', type: 'number'}, {name: 'quantite', type: 'number'},
                {name: 'montant', type: 'number'}, {name: 'marge', type: 'number'},
                {name: 'pourcentageMarge', type: 'number'}],
            proxy: {
                type: 'ajax',
                url: '../api/v1/ca-zone-geo/detail',
                extraParams: parametres,
                reader: {type: 'json', root: 'data', totalProperty: 'total'}
            }
        });
        const fenetre = Ext.create('Ext.window.Window', {
            title: 'Produits pris en compte — ' + (parametres.libelle || 'toutes les lignes'),
            modal: true,
            maximizable: true,
            width: Math.min(1150, Ext.getBody().getViewSize().width - 60),
            height: Math.min(620, Ext.getBody().getViewSize().height - 60),
            layout: 'fit',
            items: [{
                    xtype: 'gridpanel',
                    itemId: 'grilleDetail',
                    store: store,
                    features: [{ftype: 'summary'}],
                    viewConfig: {
                        columnLines: true,
                        emptyText: '<div style="margin:20px;">Aucun produit sur ce périmètre</div>',
                        deferEmptyText: false
                    },
                    columns: [
                        {text: 'CIP', dataIndex: 'cip', width: 110,
                            summaryRenderer: function () {
                                return '<b>TOTAL</b>';
                            }},
                        {text: 'Désignation', dataIndex: 'designation', flex: 1, minWidth: 220},
                        {text: 'Prix d\'achat', dataIndex: 'prixAchat', width: 100, align: 'right',
                            renderer: function (v) {
                                return me.formatMontant(v);
                            }},
                        {text: 'Prix de vente', dataIndex: 'prixVente', width: 100, align: 'right',
                            renderer: function (v) {
                                return me.formatMontant(v);
                            }},
                        {text: 'Quantité', dataIndex: 'quantite', width: 90, align: 'right',
                            renderer: function (v) {
                                return me.formatMontant(v);
                            },
                            summaryType: 'sum',
                            summaryRenderer: function (v) {
                                return '<b>' + me.formatMontant(v) + '</b>';
                            }},
                        {text: 'Montant', dataIndex: 'montant', width: 120, align: 'right',
                            renderer: function (v) {
                                return '<b>' + me.formatMontant(v) + '</b>';
                            },
                            summaryType: 'sum',
                            summaryRenderer: function (v) {
                                return '<b>' + me.formatMontant(v) + '</b>';
                            }},
                        {text: 'Marge', dataIndex: 'marge', width: 110, align: 'right',
                            renderer: function (v) {
                                return me.formatMarge(v);
                            },
                            summaryType: 'sum',
                            summaryRenderer: function (v) {
                                return me.formatMarge(v);
                            }},
                        {text: '% marge', dataIndex: 'pourcentageMarge', width: 80, align: 'right',
                            renderer: function (v) {
                                return me.formatPourcentageMarge(v);
                            }}
                    ]
                }],
            dockedItems: [{
                    xtype: 'toolbar',
                    dock: 'bottom',
                    items: ['->', {
                            text: 'Imprimer',
                            iconCls: 'printable',
                            tooltip: 'Éditer ces produits en PDF',
                            handler: function () {
                                me.imprimerDetail(parametres);
                            }
                        }, {
                            text: 'Excel',
                            iconCls: 'export_excel_icon',
                            tooltip: 'Exporter ces produits vers Excel',
                            handler: function () {
                                window.open('../api/v1/ca-zone-geo/detail/excel?'
                                        + Ext.Object.toQueryString(parametres));
                            }
                        }, {
                            text: 'Créer un inventaire',
                            iconCls: 'icon-grid',
                            tooltip: 'Créer un inventaire sur ces produits',
                            handler: function () {
                                me.inventaireDepuisDetail(parametres, store);
                            }
                        }, {
                            text: 'Fermer',
                            handler: function () {
                                fenetre.close();
                            }
                        }]
                }]
        });
        fenetre.show();
        store.load();
    },

    imprimerDetail: function (parametres) {
        // L'onglet est ouvert PENDANT le clic : ouvert depuis la reponse, le navigateur y verrait
        // une fenetre surgissante et la bloquerait.
        const onglet = window.open('', '_blank');
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/ca-zone-geo/detail/pdf',
            params: parametres,
            success: function (reponse) {
                const json = Ext.JSON.decode(reponse.responseText, true) || {};
                if (json.success && json.msg) {
                    onglet.location = json.msg;
                } else {
                    if (onglet && !onglet.closed) {
                        onglet.close();
                    }
                    Ext.Msg.alert('Message', json.msg || 'Impossible de générer le PDF');
                }
            },
            failure: function (reponse) {
                if (onglet && !onglet.closed) {
                    onglet.close();
                }
                Ext.Msg.alert('Message', 'Le serveur n\'a pas répondu : ' + reponse.status);
            }
        });
    },

    inventaireDepuisDetail: function (parametres, store) {
        const nombre = store.getCount();
        Ext.Msg.confirm('Inventaire',
                'Créer un inventaire avec les <b>' + nombre + ' produit(s)</b> de ce détail&nbsp;?',
                function (choix) {
                    if (choix !== 'yes') {
                        return;
                    }
                    const attente = Ext.MessageBox.wait('Création de l\'inventaire . . .', 'Veuillez patienter');
                    Ext.Ajax.request({
                        method: 'POST',
                        url: '../api/v1/ca-zone-geo/detail/inventaire?' + Ext.Object.toQueryString(parametres),
                        callback: function (options, succes, reponse) {
                            attente.hide();
                            const json = Ext.JSON.decode(reponse.responseText, true) || {};
                            Ext.Msg.alert('Inventaire',
                                    json.msg || (json.success ? 'Inventaire créé.' : 'La création a échoué.'));
                        }
                    });
                });
    },

    /** Evolution en petit sous le montant : « +12,5 % » vert, « -3,0 % » rouge, « - » quand la tranche precedente est a zero. */
    formatEvolutionPetite: function (v) {
        if (v === null || v === undefined || v === '') {
            return '<div style="font-size:10px;color:#999;">-</div>';
        }
        const couleur = v > 0 ? '#1e7e34' : (v < 0 ? '#c0392b' : '#333');
        return '<div style="font-size:10px;color:' + couleur + ';">' + (v > 0 ? '+' : '')
                + Ext.util.Format.number(v, '0.0') + ' %</div>';
    },

    formatEvolution: function (v) {
        if (v === null || v === undefined || v === '') {
            return '<span style="color:#999;">-</span>';
        }
        const couleur = v > 0 ? '#1e7e34' : (v < 0 ? '#c0392b' : '#333');
        return '<span style="color:' + couleur + ';font-weight:bold;">' + (v > 0 ? '+' : '')
                + Ext.util.Format.number(v, '0.0') + ' %</span>';
    },

    construireGrille: function (json, grilleCible, regroupementCible) {
        const me = this;
        const grilleVisee = grilleCible || me.getGrille();
        const regroupement = regroupementCible || (json.data && me.getRegroupement().getValue());
        const parGammeOuLabo = regroupement === 'GAMME' || regroupement === 'LABORATOIRE';
        const champs = ['zoneId', 'zone', 'familleId', 'famille', 'gammeId', 'gamme', 'laboratoireId', 'laboratoire', 'libelle', {name: 'total', type: 'number'},
            {name: 'evolution', type: 'auto'}, {name: 'marge', type: 'number'},
            {name: 'montantHt', type: 'number'}, {name: 'achat', type: 'number'},
            {name: 'pourcentageMarge', type: 'number'}];
        const colonnes = [];
        if (parGammeOuLabo) {
            colonnes.push({text: regroupement === 'GAMME' ? 'Gamme' : 'Laboratoire', dataIndex: 'libelle',
                flex: 1.2, minWidth: 140,
                summaryRenderer: function () {
                    return '<b>TOTAL</b>';
                }});
        }
        if (!parGammeOuLabo && regroupement !== 'FAMILLE') {
            colonnes.push({text: 'Zone géographique', dataIndex: 'zone', flex: 1.2, minWidth: 140,
                summaryRenderer: function () {
                    return '<b>TOTAL</b>';
                }});
        }
        if (!parGammeOuLabo && regroupement !== 'ZONE') {
            colonnes.push({text: 'Famille d\'articles', dataIndex: 'famille', flex: 1.2, minWidth: 140,
                summaryRenderer: regroupement === 'FAMILLE' ? function () {
                    return '<b>TOTAL</b>';
                } : undefined});
        }
        (json.tranches || []).forEach(function (t, indice) {
            champs.push({name: 't_' + t.cle, type: 'number'});
            champs.push({name: 'e_' + t.cle, type: 'auto'});
            colonnes.push({
                text: t.libelle,
                dataIndex: 't_' + t.cle,
                align: 'right',
                // Largeur selon le libelle : « 09/2026 » tient en 95 px, « S36 (31/08-06/09) » en 130 px.
                width: Math.max(105, 16 + 7 * t.libelle.length),
                // Montant, et dessous l'evolution par rapport a la tranche precedente (de tel mois a tel mois)
                renderer: function (v, meta, rec) {
                    return me.formatMontant(v) + (indice > 0 ? me.formatEvolutionPetite(rec.get('e_' + t.cle)) : '');
                },
                summaryType: 'sum',
                summaryRenderer: function (v) {
                    return '<b>' + me.formatMontant(v) + '</b>'
                            + (indice > 0 ? me.formatEvolutionPetite((json.evolutionsTranches || {})[t.cle]) : '');
                }
            });
        });
        colonnes.push({
            text: 'Total',
            dataIndex: 'total',
            align: 'right',
            width: 115,
            renderer: function (v) {
                return '<b>' + me.formatMontant(v) + '</b>';
            },
            summaryType: 'sum',
            summaryRenderer: function (v) {
                return '<b>' + me.formatMontant(v) + '</b>';
            }
        });
        /* Marge en valeur et en pourcentage (point 19). La formule est celle de l'ecran « Marge sur
         * produits » du menu Analyse de gestion, seule reference retenue : (vente - remise - TVA)
         * moins le prix d'achat FIGE sur la ligne de vente, le pourcentage se rapportant au hors
         * taxes. Les totaux ne sont pas la somme des colonnes affichees mais ceux que le serveur
         * calcule sur les cumuls : additionner des pourcentages n'aurait aucun sens. */
        colonnes.push({
            text: 'Marge',
            dataIndex: 'marge',
            align: 'right',
            width: 110,
            renderer: function (v) {
                return me.formatMarge(v);
            },
            summaryRenderer: function () {
                return '<b>' + me.formatMarge(json.margeGenerale) + '</b>';
            }
        });
        colonnes.push({
            text: '% marge',
            dataIndex: 'pourcentageMarge',
            align: 'right',
            width: 80,
            renderer: function (v) {
                return me.formatPourcentageMarge(v);
            },
            summaryRenderer: function () {
                return '<b>' + me.formatPourcentageMarge(json.pourcentageMargeGeneral) + '</b>';
            }
        });
        colonnes.push({
            text: 'Évolution<br/><span style="font-weight:normal;font-size:10px;">1re → dernière tranche</span>',
            dataIndex: 'evolution',
            align: 'right',
            width: 95,
            renderer: me.formatEvolution,
            summaryRenderer: function () {
                return me.formatEvolution(json.evolutionGenerale);
            }
        });
        // Detail de la ligne : les produits qui composent ce montant (aussi par gamme / laboratoire, retours du 12/09).
        colonnes.push({
            xtype: 'actioncolumn',
            text: 'Détail',
            width: 55,
            align: 'center',
            menuDisabled: true,
            sortable: false,
            /* colonne ajoutee au chargement, apres l'habillage de l'ecran : dessin au trait si l'ecran est au theme */
            items: [{
                    icon: grilleVisee.hasCls('theme-grille') ? null : 'resources/images/icons/fam/application_view_list.png',
                    iconCls: grilleVisee.hasCls('theme-grille') ? 'act-ico act-voir' : undefined,
                    tooltip: 'Voir les produits pris en compte dans cette ligne',
                    altText: 'Voir les produits de cette ligne',
                    handler: function (grille, ligne) {
                        me.ouvrirDetailLigne(grille.getStore().getAt(ligne));
                    }
                }]
        });
        const store = Ext.create('Ext.data.Store', {fields: champs, data: json.data || []});
        grilleVisee.reconfigure(store, colonnes);
    },

    construireCourbe: function (json) {
        const me = this;
        const panneau = me.getPanneauCourbe();
        const tranches = json.tranches || [];
        const lignes = (json.data || []).slice(0, me.courbesMax);
        panneau.removeAll(true);
        panneau.update('');
        if (!tranches.length) {
            panneau.update('<div style="margin:20px;color:#666;">Aucune vente sur la période.</div>');
            return;
        }
        // Store transpose : une ligne par tranche, un champ par serie (les plus fortes) plus le total.
        const series = lignes.map(function (l, i) {
            return {champ: 's' + i, titre: l.libelle};
        });
        series.push({champ: 'sTotal', titre: 'TOTAL'});
        const champs = ['periode'].concat(series.map(function (s) {
            return {name: s.champ, type: 'number'};
        }));
        const donnees = tranches.map(function (t) {
            const ligne = {periode: t.libelle};
            lignes.forEach(function (l, i) {
                ligne['s' + i] = l['t_' + t.cle] || 0;
            });
            ligne.sTotal = (json.totauxTranches || {})[t.cle] || 0;
            return ligne;
        });
        const store = Ext.create('Ext.data.Store', {fields: champs, data: donnees});
        const chart = Ext.create('Ext.chart.Chart', {
            itemId: 'courbe',
            style: 'background:#fff',
            animate: true,
            insetPadding: 30,
            store: store,
            legend: {position: 'bottom'},
            axes: [{
                    type: 'Numeric',
                    position: 'left',
                    minimum: 0,
                    grid: true,
                    fields: series.map(function (s) {
                        return s.champ;
                    }),
                    title: 'Chiffre d\'affaires',
                    label: {renderer: Ext.util.Format.numberRenderer('0,0')}
                }, {
                    type: 'Category',
                    position: 'bottom',
                    fields: ['periode'],
                    title: false
                }],
            series: series.map(function (s) {
                return {
                    type: 'line',
                    axis: 'left',
                    xField: 'periode',
                    yField: s.champ,
                    title: s.titre,
                    highlight: {size: 6, radius: 6},
                    smooth: false,
                    markerConfig: {type: 'circle', size: 4, radius: 4, 'stroke-width': 0},
                    style: s.champ === 'sTotal' ? {'stroke-width': 3, 'stroke-dasharray': 6} : {'stroke-width': 2},
                    tips: {
                        trackMouse: true,
                        width: 320,
                        height: 34,
                        renderer: function (storeItem) {
                            this.setTitle(s.titre + ' - ' + storeItem.get('periode') + ' : '
                                    + me.formatMontant(storeItem.get(s.champ)));
                        }
                    }
                };
            })
        });
        panneau.add(chart);
    },

    afficherTotaux: function (json) {
        const me = this;
        const fr = function (iso) {
            return iso ? Ext.Date.format(Ext.Date.parse(iso, 'Y-m-d'), 'd/m/Y') : '';
        };
        const nb = (json.tranches || []).length;
        me.getPeriodeTexte().setValue('du ' + fr(json.debut) + ' au ' + fr(json.fin) + ' (' + nb + ' tranche'
                + (nb > 1 ? 's' : '') + ')');
        me.getTotalTexte().setValue(me.formatMontant(json.totalGeneral));
        me.getEvolutionTexte().setValue(me.formatEvolution(json.evolutionGenerale));
    },

    exporterExcel: function () {
        window.open('../api/v1/ca-zone-geo/excel?' + Ext.Object.toQueryString(this.parametres()));
    },

    // Meme methode que les autres editions : le serveur produit le PDF et renvoie son URL, ouverte
    // dans un nouvel onglet.
    imprimerPdf: function () {
        const me = this;
        // L'onglet est ouvert DANS le clic : ouvert plus tard, a l'arrivee de la reponse, le
        // navigateur le prend pour une fenetre surgissante et le bloque des que l'edition dure.
        // Il affiche « Édition en cours... » puis recoit le PDF ; il se ferme si l'edition echoue.
        const onglet = window.PrestigeEditions.ouvrirOnglet();
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/ca-zone-geo/pdf',
            params: me.parametres(),
            timeout: 600000,
            callback: function (opts, success, response) {
                let json = {};
                try {
                    json = Ext.decode(response.responseText);
                } catch (e) {
                }
                if (success && json.success && json.msg) {
                    window.PrestigeEditions.afficher(onglet, '..' + json.msg);
                } else {
                    window.PrestigeEditions.fermer(onglet);
                    Ext.Msg.alert('Message', json.msg || 'L\'édition a échoué');
                }
            }
        });
    }
});
