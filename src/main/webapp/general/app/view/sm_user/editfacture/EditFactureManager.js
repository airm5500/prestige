/* global Ext */


var url_services_data_facturation = '../api/v1/facture-tiers-payant/list';
var url_services_data_typefacture = '../webservices/sm_user/typefacture/ws_data.jsp';
var url_services_transaction_facturation = '../api/v1/facture-tiers-payant/transaction?mode=';
var url_services_pdf_tiers_payant = '../webservices/sm_user/facturation/ws_rp_facture_tiers_payant.jsp?lg_FACTURE_ID=';
var url_services_pdf_fournisseurs = '../webservices/sm_user/facturation/ws_rp_facture_fournisseur.jsp?lg_FACTURE_ID=';
var url_services_data_tiers_payant = '../webservices/tierspayantmanagement/tierspayant/ws_search_data.jsp';
var url_services_data_grossiste = "../webservices/configmanagement/grossiste/ws_data.jsp";
var Me;
var valdatedebut;
var valdatefin;
var myAppController;
var groupeStore, groupesStore;
var factureStore;
var searchstore;

function amountformat(val) {
    return Ext.util.Format.number(val, '0,000.');
}

/**
 * Complement de date pour les info-bulles FNE : " le 10/08/2026 14:32:05" quand la date de
 * l'appel FNE est connue.
 *
 * Quand elle ne l'est pas, l'info-bulle le DIT au lieu de se taire : sans mention, l'utilisateur
 * ne peut pas distinguer une date manquante d'un oubli du logiciel. La date vient de la trace
 * fne_invoice, alimentee a chaque appel FNE ; les factures certifiees AVANT la mise en place de
 * cette trace n'en ont pas, et n'en auront jamais - c'est aussi pour cette raison qu'elles ne
 * peuvent pas faire l'objet d'un avoir sans rattachement manuel.
 *
 * @param {String} prefixe texte de liaison, par exemple " le "
 * @param {String} valeur date deja formatee renvoyee par l'API, vide si inconnue
 * @param {String} mentionSiInconnue texte affiche a la place de la date, quand elle est inconnue
 */
function complementDateFne(prefixe, valeur, mentionSiInconnue) {
    if (valeur) {
        return prefixe + valeur;
    }
    return mentionSiInconnue || ' (date inconnue)';
}

/** Mention affichee quand la date de certification n'a pas ete conservee. */
var DATE_CERTIFICATION_INCONNUE = ' (date inconnue : certification ant&eacute;rieure &agrave; la version actuelle)';

/**
 * Etat FNE d'une facture, une ligne par evenement : la certification, puis l'avoir s'il existe.
 *
 * Une facture qui a fait l'objet d'un avoir reste une facture certifiee : afficher le seul avoir
 * faisait disparaitre la certification et sa date, alors que les deux informations sont utiles.
 * Les deux lignes sont construites a partir des champs deja presents sur la ligne de la grille
 * (fneUrl, fneAvoirReference et leurs dates) : aucun appel supplementaire au serveur.
 *
 * @return {String[]} les lignes a afficher, dans l'ordre chronologique
 */
function lignesEtatFne(rec) {
    var lignes = [];
    var piece = PrestigeModeFne.piece(rec);
    if (piece.certifiee) {
        lignes.push((piece.test ? 'TEST, sans valeur fiscale : facture certifi&eacute;e (' + Ext.String.htmlEncode(piece.reference) + ')'
                : 'Facture certifi&eacute;e')
                + complementDateFne(' le ', piece.date, DATE_CERTIFICATION_INCONNUE));
    }
    if (piece.avoir) {
        lignes.push((piece.test ? 'Avoir de TEST ' : 'Avoir FNE ') + piece.avoir
                + complementDateFne(', effectu&eacute; le ', piece.avoirDate));
    }
    return lignes;
}

/**
 * Traduit les entites HTML d'un texte ("Annul&eacute;e" -> "Annulée").
 * Ext.util.Format.htmlDecode ne connait que &amp; &lt; &gt; &quot; et &#39; : il laisserait
 * "&eacute;" tel quel dans l'info-bulle. Le contenu est place dans un textarea, dont la
 * propriete value rend le texte deja decode (et ou aucun balisage n'est interprete).
 */
function decoderEntitesHtml(texte) {
    var zone = decoderEntitesHtml.zone;
    if (!zone) {
        zone = decoderEntitesHtml.zone = document.createElement('textarea');
    }
    zone.innerHTML = texte;
    return zone.value;
}

/**
 * Renderer qui pose une info-bulle rappelant le libelle de la colonne et la valeur affichee.
 * Sur les petits ecrans la colonne est trop etroite pour tout montrer : l'info-bulle redonne
 * l'information complete au survol, sans changer l'affichage de la cellule.
 *
 * @param {String} libelle libelle de la colonne, repris en tete de l'info-bulle
 * @param {Function} formateur formatage optionnel de la valeur (ex : amountformat)
 */
/**
 * Retour du 22/11 : groupe de tiers payant choisi dans la barre des factures ('' : tous). Lu par la liste, la
 * pagination, l'impression du releve et l'export Excel : les quatre donnent les memes factures.
 */
function groupeFactureChoisi() {
    var c = Ext.getCmp('groupeFacture'), v = c ? c.getValue() : null;
    return typeof v === 'number' && v > 0 ? v : '';
}

/** Retour du 22/11 : valeur de la cellule en gras (et en couleur si demandee). */
function enGras(couleur, formateur) {
    return function (value, meta, rec) {
        var affiche = formateur ? formateur(value, meta, rec) : value;
        affiche = (affiche === null || affiche === undefined) ? '' : affiche;
        return '<span class="facture-gras" style="font-weight:bold' + (couleur ? ';color:' + couleur : '') + '">' + affiche + '</span>';
    };
}

function renduAvecInfobulle(libelle, formateur) {
    return function (value, meta, rec) {
        var affiche = formateur ? formateur(value, meta, rec) : value;
        var texte = (affiche === null || affiche === undefined) ? '' : String(affiche);
        // stripTags : la cellule "Code Facture" peut contenir du HTML (mention "Annulee - avoir") ;
        // decoderEntitesHtml : sans quoi l'info-bulle afficherait "Annul&eacute;e" en toutes lettres ;
        // htmlEncode : la valeur part dans un attribut HTML entre guillemets (organismes avec
        // apostrophe, guillemets ou esperluette dans leur raison sociale).
        meta.tdAttr = 'data-qtip="'
                + Ext.String.htmlEncode(libelle + ' : ' + decoderEntitesHtml(Ext.util.Format.stripTags(texte))
                        /* demande du 31/12 : qui a genere la facture, et quand (le nom est encode deux fois) */
                        + (rec && rec.get('generation') ? '<br/>' + Ext.String.htmlEncode(rec.get('generation')) : ''))
                + '"';
        return affiche;
    };
}
Ext.define('testextjs.view.sm_user.editfacture.EditFactureManager', {
    extend: 'Ext.grid.Panel',
    xtype: 'facturemanager',
    id: 'facturemanagerID',
    requires: ['testextjs.view.commun.ChampPeriode', 'testextjs.view.commun.DroitGenerationFacture',
        'Ext.selection.CellModel',
        'Ext.selection.CheckboxModel',
        'Ext.grid.*',
        'Ext.window.Window',
        'Ext.data.*',
        'Ext.util.*',
        'Ext.form.*',
        'Ext.JSON.*',
        'testextjs.model.Facture',
        'testextjs.view.sm_user.editfacture.action.add',
        'Ext.ux.ProgressBarPager'
    ],
    title: 'Gestion des facturations ',
    frame: true,
    /* Memorisation des colonnes par poste (voir app.js). */
    stateful: true,
    stateId: 'grille-facture-manager',
    // repere les info-bulles issues de cet ecran, cf. marquerInfobullesDeLaListe()
    cls: 'facture-liste',
    width: "98%",
    height: 580,
    viewConfig: {
        // survol : la classe standard d'ExtJS, pour que la ligne soit orange
        // comme dans toutes les autres grilles (vente-theme.css). Cette grille
        // avait sa propre classe et son propre jaune pale.
        trackOver: true,
        // coche de selection masquee (CSS) pour les lignes non supprimables :
        // reglees, partiellement reglees ou avec facture/avoir FNE
        getRowClass: function (rec) {
            return testextjs.view.sm_user.editfacture.EditFactureManager.estSupprimable(rec)
                    ? '' : 'facture-non-supprimable';
        }
    },
    statics: {
        /**
         * Plan du 14/11, point 4 : cellule « Envoi » (email ; WhatsApp depuis la demande du 15/11). Le bouton de la
         * cellule demande confirmation au premier clic (10 s), envoie au second ; il affiche ensuite le dernier envoi
         * PAR CE CANAL (date) ou son echec (motif au survol).
         */
        celluleEnvoi: function (rec, meta) {
            var h = Ext.String.htmlEncode, mode = rec.get('modeEnvoi');
            if (mode === 'API') {
                return '<span class="fm-info">API : pas encore disponible</span>';
            }
            if (mode !== 'MAIL' && mode !== 'WHATSAPP') {
                return '';
            }
            var wa = mode === 'WHATSAPP', dest = wa ? rec.get('mobileTp') : rec.get('mailTp'),
                    canal = wa ? 'par WhatsApp' : 'par email', etat = rec.etatEnvoi, texte, cls, bulle;
            /* un envoi fait par l'autre canal (avant un changement de mode) ne dit rien de celui-ci */
            var statut = (rec.get('envoiMode') || 'MAIL') === mode ? rec.get('envoiStatut') : '';
            if (!dest) {
                texte = wa ? 'Numéro manquant' : 'Adresse manquante';
                cls = 'fm-sans';
                bulle = wa ? 'Renseignez un numéro mobile valide (champ Mobile) sur la fiche du tiers payant'
                        : 'Renseignez l\'adresse email sur la fiche du tiers payant';
            } else if (etat === 'confirmer') {
                texte = 'Confirmer l\'envoi ?';
                cls = 'fm-confirmer';
                bulle = 'Cliquez encore pour envoyer la facture ' + canal + ' à ' + dest;
            } else if (etat === 'encours') {
                texte = 'Envoi en cours…';
                cls = 'fm-encours';
                bulle = 'Envoi ' + canal + ' à ' + dest;
            } else if (rec.refusEnvoi) {
                texte = '✖ Refusé';
                cls = 'fm-echec';
                bulle = rec.refusEnvoi;
            } else if (statut === 'ENVOYEE') {
                texte = '✔ Envoyée le ' + String(rec.get('envoiDate')).substring(0, 16);
                cls = 'fm-envoyee';
                bulle = 'Envoyée ' + canal + ' le ' + rec.get('envoiDate') + ' à ' + rec.get('envoiDestinataire')
                        + '. Cliquez pour la renvoyer.';
            } else if (statut === 'EN_ATTENTE') {
                /* 24/12 : remise a WhatsApp Web, pas encore partie */
                texte = '◷ En attente';
                cls = 'fm-simulee';
                bulle = 'Demandée le ' + rec.get('envoiDate') + ' pour ' + rec.get('envoiDestinataire')
                        + ' : WhatsApp Web l\'enverra selon ses heures d\'envoi. Rien d\'autre à faire.';
            } else if (statut === 'SIMULEE') {
                texte = '◌ Simulée le ' + String(rec.get('envoiDate')).substring(0, 16);
                cls = 'fm-simulee';
                bulle = 'Envoi simulé le ' + rec.get('envoiDate') + ' : le compte WhatsApp est en mode test, rien'
                        + ' n\'est parti. Cliquez pour recommencer.';
            } else if (statut === 'ECHEC') {
                texte = '✖ Échec : réessayer';
                cls = 'fm-echec';
                bulle = 'Échec le ' + rec.get('envoiDate') + ' : ' + rec.get('envoiErreur');
            } else {
                texte = wa ? '✆ Envoyer' : '✉ Envoyer';
                cls = wa ? 'fm-whatsapp' : '';
                bulle = 'Envoyer la facture ' + canal + ' à ' + dest;
            }
            meta.tdAttr = 'data-qtip="' + h(h(bulle)) + '"';
            return '<span class="fm-btn ' + cls + '">' + h(texte) + '</span>';
        },
        estSupprimable: function (rec) {
            return rec.get('str_STATUT') !== 'paid' && Number(rec.get('dbl_MONTANT_PAYE') || 0) <= 0
                    && !rec.get('fneUrl') && !rec.get('fneAvoirUrl') && rec.get('isALLOWED');
        }
    },
    listeners: {
        render: function (grid) {
            /* retour du 30/11 : ouvert depuis le pointage des bons, la facture du bon est recherchee par son numero
               (sans la periode ni les autres filtres) puis selectionnee */
            var d = this.odatasource;
            if (d && d.codeFacture) {
                this.cible = d.codeFacture;
                Ext.getCmp('rechecherFacture').setValue(d.codeFacture);
                Ext.getCmp('lg_TIERS_PAYANT_ID').clearValue();
                Ext.getCmp('filtreImpayes').setValue('');
                Ext.getCmp('groupeFacture').clearValue();
            }
            this.onRechClick();
        },
        cellclick: function (view, td, ci, rec, tr, ri, e) {
            if (e && e.getTarget('.fm-btn')) {
                this.clicEnvoi(rec);
            }
        }
    },
    /**
     * Plan du 14/11, point 4 : premier clic = confirmation dans le bouton (10 s), second clic = envoi (par email ou,
     * depuis le 15/11, par WhatsApp selon le mode de la fiche du tiers payant).
     */
    clicEnvoi: function (rec) {
        var me = this, id = rec.get('lg_FACTURE_ID');
        var rafraichir = function () {
            var i = me.getStore().indexOf(rec);
            if (i >= 0 && !me.isDestroyed) {
                me.getView().refreshNode(i);
            }
        };
        var mode = rec.get('modeEnvoi'), wa = mode === 'WHATSAPP';
        if ((mode !== 'MAIL' && !wa) || !(wa ? rec.get('mobileTp') : rec.get('mailTp')) || rec.etatEnvoi === 'encours') {
            return;
        }
        if (rec.etatEnvoi !== 'confirmer') {
            var marque = Date.now();
            rec.etatEnvoi = 'confirmer';
            rec.marqueEnvoi = marque;
            rec.refusEnvoi = null;
            rafraichir();
            Ext.defer(function () {
                if (rec.etatEnvoi === 'confirmer' && rec.marqueEnvoi === marque) {
                    rec.etatEnvoi = null;
                    rafraichir();
                }
            }, 10000);
            return;
        }
        rec.etatEnvoi = 'encours';
        rafraichir();
        Ext.Ajax.request({
            method: 'POST',
            url: '../api/v1/facture-envoi/' + encodeURIComponent(id) + (wa ? '/whatsapp' : '/mail'),
            callback: function (opt, reussi, response) {
                var o = response && response.responseText ? Ext.JSON.decode(response.responseText, true) : null;
                rec.etatEnvoi = null;
                if (o && o.statut) {
                    rec.set({envoiDate: o.date, envoiStatut: o.statut, envoiDestinataire: o.destinataire || '',
                        envoiErreur: o.success ? '' : (o.message || ''), envoiMode: o.mode || mode});
                    rec.commit();
                    rec.refusEnvoi = null;
                } else {
                    rec.refusEnvoi = (o && o.message) || ('L\'envoi n\'a pas pu être fait (erreur '
                            + (response ? response.status : '?') + ')');
                }
                rafraichir();
                if (window.PrestigeToast) {
                    PrestigeToast.afficher((o && o.message) || rec.refusEnvoi,
                            {niveau: o && (o.statut === 'SIMULEE' || o.statut === 'EN_ATTENTE') ? 'info' : (o && o.success ? 'ok' : 'erreur'),
                                titre: 'Facture ' + rec.get('str_CODE_FACTURE')});
                }
            }
        });
    },
    /**
     * Marque l'info-bulle quand elle est declenchee depuis CET ecran, pour la mettre en bleu gras
     * (regle .tip-facture de vente-theme.css).
     *
     * ExtJS n'a qu'UNE info-bulle pour toute l'application : lui poser la regle directement
     * repeindrait aussi celles des autres ecrans. On regarde donc, juste avant l'affichage, si
     * l'element survole se trouve dans la grille des factures (classe facture-liste), et on pose
     * ou retire la classe en consequence. Le test porte sur le DOM et non sur une instance
     * memorisee : l'ecran peut etre ferme puis rouvert sans laisser de reference morte.
     */
    marquerInfobullesDeLaListe: function () {
        if (!Ext.tip || !Ext.tip.QuickTipManager) {
            return;
        }
        var infobulle = Ext.tip.QuickTipManager.getQuickTip();
        if (!infobulle || infobulle.marquageFactureInstalle) {
            return;
        }
        infobulle.marquageFactureInstalle = true;
        // Intercepteur sur showAt, et NON ecouteur de "beforeshow" : quand on passe d'un bouton a
        // l'autre sans que l'info-bulle disparaisse entre-temps, elle n'est pas re-affichee et
        // "beforeshow" ne se declenche pas - le bleu gras serait alors reste colle a l'info-bulle
        // d'un autre ecran (constate au navigateur). showAt, lui, est appele a chaque changement
        // de cible. Un intercepteur agit AVANT la mise en page : la largeur de l'info-bulle est
        // donc calculee avec le texte deja en gras, qui est plus large.
        infobulle.showAt = Ext.Function.createInterceptor(infobulle.showAt, function () {
            var cible = this.activeTarget && this.activeTarget.el;
            var dansLaListe = cible && cible.nodeType === 1 && cible.closest
                    && cible.closest('.facture-liste');
            if (dansLaListe) {
                this.addCls('tip-facture');
            } else {
                this.removeCls('tip-facture');
            }
        });
    },
    initComponent: function () {

        Me = this;
        var _this = this;
        /* retour du 30/11 : ouvert depuis le pointage des bons, les champs sont crees avec le numero de la facture et
           sans filtre de tiers payant (lus dans sessionStorage a la creation) */
        if (this.odatasource && this.odatasource.codeFacture) {
            sessionStorage.setItem('searchQuery', this.odatasource.codeFacture);
            sessionStorage.removeItem('customer');
        }

        this.marquerInfobullesDeLaListe();

        myAppController = Ext.create('testextjs.controller.App', {});


        var itemsPerPage = 20;
        factureStore = new Ext.data.Store({
            model: 'testextjs.model.Facture',
            pageSize: itemsPerPage,
            autoLoad: false,
            proxy: {
                type: 'ajax',
                // URL en dur : la globale url_services_data_facturation est redefinie par
                // d'autres ecrans charges apres celui-ci (FactureRegleManager, ...), ce qui
                // renvoyait la grille vers l'ancienne JSP selon l'ordre de chargement
                url: '../api/v1/facture-tiers-payant/list',
                reader: {
                    type: 'json',
                    root: 'results',
                    totalProperty: 'total'
                }
            }

        });
        searchstore = Ext.create('testextjs.store.Statistics.TiersPayans');
        var store_typefacture = new Ext.data.Store({
            model: 'testextjs.model.TypeFacture',
            pageSize: itemsPerPage,
            autoLoad: false,
            proxy: {
                type: 'ajax',
                // URL en dur : la globale url_services_data_typefacture pointait vers une JSP
                // inexistante, le combo restait vide
                url: '../api/v1/reglement-facture/types-facture',
                reader: {
                    type: 'json',
                    root: 'results',
                    totalProperty: 'total'
                }
            }

        });



        _this.store = factureStore;
        _this.columns = _this.buildDetailsColumns();
        _this.dockedItems = _this.buildDocked();
        // Selection multi-pages : pruneRemoved=false conserve les coches lors du
        // changement de page; checkOnly=true n'active la coche que via la case.
        _this.selModel = Ext.create('Ext.selection.CheckboxModel', {
            mode: 'MULTI',
            checkOnly: true,
            pruneRemoved: false,
            listeners: {
                // double securite avec le masquage CSS de la coche
                beforeselect: function (sm, rec) {
                    return testextjs.view.sm_user.editfacture.EditFactureManager.estSupprimable(rec);
                }
            }
        });
        // le bouton "Supprimer la selection" ne s'affiche qu'avec le privilege de suppression
        // (isALLOWED est renvoye par l'API sur chaque ligne, meme valeur pour tout l'ecran)
        factureStore.on('load', function (st, records) {
            var btn = Ext.getCmp('btnSupprimerSelectionFacture');
            if (btn && records && records.length > 0) {
                btn.setVisible(!!records[0].get('isALLOWED'));
            }
        });
        this.callParent();
        testextjs.view.commun.DroitGenerationFacture.afficher(this, ['#btnCreerFacture', '#separateurCreerFacture']);
        PrestigeModeFne.suivre(this);

    },
    buildDocked: function () {
        // _this etait declare dans initComponent : il n'existait pas dans cette
        // methode-ci, et la touche Entree sur la recherche levait
        // "ReferenceError: _this is not defined". On le redeclare ici, ou il est
        // utilise par les ecouteurs de la barre d'outils.
        var _this = this;
        return [
            {xtype: 'toolbar',
                dock: 'top',
//                padding: '8',
                items: [
                    {
                        xtype: 'datefield',
                        id: 'datedebut',
                        name: 'datedebut',
                        emptyText: 'Date debut',
                        flex: 1,
                        submitFormat: 'Y-m-d',
                        maxValue: new Date(),
                        format: 'd/m/Y',
                        value: sessionStorage.getItem('dateStart') || null,
                        listeners: {
                            'change': function (me) {

                                valdatedebut = me.getSubmitValue();
                                Ext.getCmp('datefin').setMinValue(me.getValue());
                            }
                        }
                    }, {
                        xtype: 'tbseparator'
                    }, {
                        xtype: 'datefield',
                        id: 'datefin',
                        /* plan du 21/11, point 7.2 (retour du 22/11) : selecteur de periode unique, menu FACTURATION */
                        /* retour du 22/11 : champ unique trop long (souple = place des deux anciens champs) : largeur fixe */
                        plugins: [{ptype: 'champperiode', largeur: 205, debut: 'datedebut', declencher: 'btnRechercherFactures'}],
                        name: 'datefin',
                        emptyText: 'Date fin',
                        maxValue: new Date(),
                        submitFormat: 'Y-m-d',
                        flex: 1,
                        format: 'd/m/Y',
                        value: sessionStorage.getItem('datefin') || null,
                        listeners: {
                            'change': function (me) {
                                valdatefin = me.getSubmitValue();
                                Ext.getCmp('datedebut').setMaxValue(me.getValue());
                            }
                        }
                    }
                    , '-',
                    {
                        xtype: 'textfield',
                        id: 'rechecherFacture',
                        width: 150,
                        value: sessionStorage.getItem('searchQuery') || '',
                        emptyText: 'Rech',
                        listeners: {
                            specialKey: function (field, e) {
                                if (e.getKey() === e.ENTER) {
                                    _this.onRechClick(); // _this = la vue liste ; la globale Me est ecrasee par la vue de detail
                                }
                            }
                        }
                    },
                    /* retour du 22/11 : le bouton Rechercher suit le champ de recherche */
                    {
                        text: 'rechercher', /* libelle d'origine garde (le bouton a seulement change de place) */
                        itemId: 'btnRechercherFactures',
                        tooltip: 'Rechercher',
                        iconCls: 'searchicon',

                        scope: this,
                        handler: this.onRechClick
                    }, '-',
                    /* retour du 22/11 : selecteur de groupe de tiers payant. Il se combine aux autres filtres : la liste
                       des tiers payants ne propose plus que ceux du groupe, et un tiers payant hors du groupe est retire. */
                    {
                        xtype: 'combobox',
                        id: 'groupeFacture',
                        itemId: 'groupeFacture',
                        flex: 1.3,
                        minWidth: 150,
                        store: Ext.create('Ext.data.Store', {
                            fields: [{name: 'lg_GROUPE_ID', type: 'int'}, 'str_LIBELLE'],
                            pageSize: 10,
                            proxy: {type: 'ajax', url: '../api/v1/groupe-tierspayant/list',
                                reader: {type: 'json', root: 'data', totalProperty: 'total'}}
                        }),
                        pageSize: 10,
                        valueField: 'lg_GROUPE_ID',
                        displayField: 'str_LIBELLE',
                        queryMode: 'remote',
                        minChars: 1,
                        emptyText: 'Groupe de tiers payant...',
                        listConfig: {loadingText: 'Recherche...', emptyText: 'Aucun groupe.'},
                        listeners: {
                            select: function (c) {
                                _this.changerGroupe(groupeFactureChoisi() || null);
                            },
                            change: function (c, v) {
                                if (!v && _this.groupeActif) {
                                    _this.changerGroupe(null);
                                }
                            }
                        }
                    },
                    {
                        xtype: 'combobox',
                        id: 'lg_TIERS_PAYANT_ID',
                        flex: 2,
                        store: searchstore,
                        pageSize: 10,
                        valueField: 'lg_TIERS_PAYANT_ID',
                        displayField: 'str_FULLNAME',
                        minChars: 2,
                        queryMode: 'remote',
                        enableKeyEvents: true,
                        emptyText: 'Selectionner tiers payant...',
                        value: sessionStorage.getItem('customer') || null,
                        listConfig: {
                            loadingText: 'Recherche...',
                            emptyText: 'Pas de donn&eacute;es trouv&eacute;es.',
                            getInnerTpl: function () {
                                return '<span>{str_FULLNAME}</span>';
                            }

                        },
                        listeners: {
                            keypress: function (field, e) {

                                if (e.getKey() === e.BACKSPACE || e.getKey() === 46) {

                                    if (field.getValue().length <= 2) {
                                        field.getStore().load();
                                    }

                                }

                            },
                            select: function (cmp) {
                                _this.onRechClick(); // _this = la vue liste ; la globale Me est ecrasee par la vue de detail
                            }

                        }
                    }, {
                        xtype: 'tbseparator'
                    },

                    {
                        xtype: 'combobox',
                        flex: 1,
                        margin: '0 5 0 0',
                        labelWidth: 5,
                        id: 'filtreImpayes',
                        store: Ext.create('Ext.data.ArrayStore', {
                            data: [['', 'Tout'], ['non_regle', 'Non réglées'], ['partiel', 'Partiellement réglées'], ['payes', 'Factures réglées']],
                            fields: [{name: 'id', type: 'string'}, {name: 'libelle', type: 'string'}]
                        }),

                        valueField: 'id',
                        displayField: 'libelle',
                        typeAhead: false,
                        queryMode: 'local',
                        value: '',
                        listeners: {

                            select: function (cmp) {
                                _this.onRechClick(); // _this = la vue liste ; la globale Me est ecrasee par la vue de detail
                            }

                        }

                    },
                    {
                        xtype: 'tbseparator'
                    },
                    /* plan du 21/11, point 9 : « Déjà facturé ? » (toutes les factures, sans limite de periode) */
                    {
                        text: '\uD83D\uDD0D D\u00e9j\u00e0 factur\u00e9 ?',
                        itemId: 'btnDejaFacture',
                        enableToggle: true,
                        tooltip: 'Retrouver un bon par le nom du client, son matricule ou le num\u00e9ro de bon, sur toutes les factures',
                        scope: this,
                        toggleHandler: this.onDejaFacture
                    },
                ]
            },
            /* plan du 21/11, point 7.2 (retour du 22/11) : a 1366 et 1280, la barre unique debordait deja (1 384 px pour
               1 301). Filtres et recherche sur la premiere ligne, actions sur la seconde. */
            {xtype: 'toolbar',
                dock: 'top',
                itemId: 'facturesActions',
                items: [
                    {
                        text: 'Cr&eacute;er',
                        itemId: 'btnCreerFacture',
                        hidden: true, // demande du 31/12 : affiche avec le droit « Autorisation génération de facture »
                        scope: this,
                        iconCls: 'addicon',
                        handler: this.onAddCreate
                    }, {xtype: 'tbseparator', itemId: 'separateurCreerFacture', hidden: true}, {
                        text: 'Supprimer la s&eacute;lection',
                        id: 'btnSupprimerSelectionFacture',
                        hidden: true, // affiche au chargement si l'utilisateur a le privilege de suppression
                        tooltip: 'Supprimer les factures coch&eacute;es',
                        iconCls: 'ic7 ic7-supprimer', /* retour du 22/11 */
                        scope: this,
                        handler: this.onDeleteSelection
                    }, '-',
                    {
                        text: 'Imprimer',
                        tooltip: 'Imprimer',
                        iconCls: 'importicon',
                        id: 'printInvoicereport',

                        scope: this,
                        handler: this.onPrint
                    },

                    {
                        xtype: 'tbseparator'
                    },
                    {
                        text: 'Exporter',
                        scope: this,

                        iconCls: 'export_excel_icon',
                        handler: this.exportToExcel
                    },
                    {
                        xtype: 'tbseparator'
                    },
                    {
                        text: 'Relev&eacute; FNE',
                        tooltip: 'Relev&eacute; des factures certifi&eacute;es et avoirs FNE du tiers payant',
                        iconCls: 'ic7 ic7-fne', /* retour du 22/11 */
                        scope: this,
                        handler: this.onReleveFne
                    }
                ]
            },
            this.panneauDejaFacture(),
            {
                dock: 'bottom',
                xtype: 'pagingtoolbar',
                pageSize: 20,
                id: 'balanceGridpagingbar',
                store: this.store,
                displayInfo: true,
                displayMsg: 'Données affichées {0} - {1} sur {2}',
                emptyMsg: "Pas de donnée à afficher",
                listeners: {
                    beforechange: function (page, currentPage) {
                        console.log('on beforechange ');
                        var myProxy = this.store.getProxy();
                        myProxy.params = {
                            search_value: '',
                            dt_fin: '',
                            dt_debut: '',
                            lg_customer_id: '',
                            'impayes': ''
                        };
                        var val = Ext.getCmp('rechecherFacture').getValue();
                        var lg_customer_id = "";

                        if (Ext.getCmp('lg_TIERS_PAYANT_ID').getValue() !== null && Ext.getCmp('lg_TIERS_PAYANT_ID').getValue() !== "") {
                            lg_customer_id = Ext.getCmp('lg_TIERS_PAYANT_ID').getValue();
                        }
                        let filtreImpayes = Ext.getCmp('filtreImpayes').getValue();
                        if (filtreImpayes == null || filtreImpayes == undefined) {
                            filtreImpayes = '';
                        }

                        var dt_debut = Ext.getCmp('datedebut').getSubmitValue();
                        var dt_fin = Ext.getCmp('datefin').getSubmitValue();
                        myProxy.setExtraParam('lg_customer_id', lg_customer_id);
                        myProxy.setExtraParam('search_value', val);
                        myProxy.setExtraParam('dt_debut', dt_debut);
                        myProxy.setExtraParam('dt_fin', dt_fin);
                        myProxy.setExtraParam('impayes', filtreImpayes);
                        myProxy.setExtraParam('groupe', groupeFactureChoisi());

                    }

                }
            }];
    },

    buildDetailsColumns: function () {
        /* identifiants stables par colonne : sans eux l'etat memorise n'est plus
           reconnu au retour sur le menu (cf. app.js) */
        return window.PrestigeEtatColonnes.identifier('facture', [
            {
                header: 'lg_FACTURE_ID',
                dataIndex: 'lg_FACTURE_ID',
                hidden: true,
                width: 50
            }, {
                header: 'lg_TYPE_TIERS_PAYANT_ID',
                dataIndex: 'lg_TYPE_TIERS_PAYANT_ID',
                hidden: true,
                width: 20
            }, {
                header: 'NUMERO', /* retour du 22/11 */
                dataIndex: 'str_CODE_FACTURE',
                flex: 0.5,
                renderer: renduAvecInfobulle('Numéro', function (value, meta, rec) {
                    if (rec.get('str_STATUT') === 'avoir') {
                        return '<span style="color:#c0392b;font-weight:bold;">' + value + ' (Annul&eacute;e - avoir)</span>';
                    }
                    return enGras()(value);
                })

            }, {
                header: 'Organisme',
                dataIndex: 'str_CUSTOMER_NAME',
                flex: 1,
                renderer: renduAvecInfobulle('Organisme', enGras())
            }, {
                header: 'P&eacute;riode',
                dataIndex: 'str_PERIODE',
                flex: 1.5,
                renderer: renduAvecInfobulle('Période', enGras())

            }, {
                header: 'BONS', /* retour du 22/11 */
                dataIndex: 'int_NB_DOSSIER',
                flex: 0.5,
                align: 'right',
                renderer: renduAvecInfobulle('Bons', enGras()) /* demande du 31/12 */
            }
            , {
                header: 'Montant Brut',
                dataIndex: 'MONTANTBRUT',
                flex: 1,
                renderer: renduAvecInfobulle('Montant brut', enGras('#1565c0', amountformat)),
                align: 'right'
            }
            , {
                header: 'Montant Remise',
                dataIndex: 'MONTANTREMISE',
                flex: 1,
                renderer: renduAvecInfobulle('Montant remise', amountformat),
                align: 'right'
            }, {
                header: 'Montant Forfaitaire',
                dataIndex: 'MONTANTFORFETAIRE',
                // masquee a l'affichage a la demande de l'officine ; la colonne reste
                // disponible dans le selecteur de colonnes et dans les editions
                hidden: true,
                flex: 1,
                renderer: renduAvecInfobulle('Montant forfaitaire', amountformat),
                align: 'right'
            }, {
                header: 'Montant.Net',
                dataIndex: 'dbl_MONTANT_CMDE',
                flex: 1,
                renderer: renduAvecInfobulle('Montant net', enGras('', amountformat)) /* demande du 31/12 */,
                align: 'right'
            }

            , {
                header: 'Montant Pay&eacute;',
                dataIndex: 'dbl_MONTANT_PAYE',
                flex: 1,
                renderer: renduAvecInfobulle('Montant payé', enGras('#2e7d32', amountformat)),
                align: 'right'
            }, {
                header: 'Montant Restant',
                dataIndex: 'dbl_MONTANT_RESTANT',
                flex: 1,
                renderer: renduAvecInfobulle('Montant restant', enGras('#c62828', amountformat)),
                align: 'right'
            },
            {
                header: 'Envoi',
                dataIndex: 'envoiStatut',
                width: 150,
                sortable: false,
                menuDisabled: true,
                renderer: function (v, meta, rec) {
                    return testextjs.view.sm_user.editfacture.EditFactureManager.celluleEnvoi(rec, meta);
                }
            },
            {
                header: 'Date',
                dataIndex: 'dt_CREATED',
                flex: 1,
                renderer: renduAvecInfobulle('Date de facture', enGras())

            }, {
                xtype: 'actioncolumn',
                width: 30,
                sortable: false,
                menuDisabled: true,
                items: [{
                        getClass: function (v, meta, rec) {
                            if (rec.get('fneUrl')) {
                                return 'x-hide-display';
                            }
                            if (rec.get('str_STATUT') !== "paid") {

                                if (!rec.get('isALLOWED')) {
                                    return 'lock';
                                } else {
                                    return 'unpaid';
                                }
                            } else {
                                return 'paid';
                            }
                        },
                        getTip: function (v, meta, rec) {
                            if (rec.get('fneUrl')) {
                                return '';
                            }
                            if (rec.get('str_STATUT') !== "paid") {
                                if (!rec.get('isALLOWED')) {
                                    return '';
                                } else
                                {
                                    return 'Supprimer ';
                                }


                            } else {
                                return 'Sold&eacute;e ';
                            }
                        },
                        scope: this,
                        handler: this.onRemoveClick

                    }

                ]
            },
            {
                xtype: 'actioncolumn',
                hidden: false,
                width: 30,
                sortable: false,
                menuDisabled: true,
                items: [{
                        // masque des que la facture porte une certification ou un avoir FNE valide :
                        // une seconde certification cree un doublon officiel non rattrapable
                        getClass: function (v, meta, rec) {
                            /* en Test, une facture dont la piece de test a son avoir peut etre certifiee de nouveau */
                            var piece = PrestigeModeFne.piece(rec);
                            if (rec.get('str_STATUT') === 'avoir' || (piece.test ? piece.certifiee && !piece.avoir
                                    : piece.certifiee || piece.avoir)) {
                                return 'x-hide-display';
                            }
                            return '';
                        },
                        icon: 'resources/images/icons/certication.png',
                        tooltip: 'Certification',
                        scope: this,
                        handler: this.shwoChoiceModal
                    }, {
                        // a la place : une information, pour eviter un clic par erreur
                        getClass: function (v, meta, rec) {
                            var piece = PrestigeModeFne.piece(rec);
                            return (piece.certifiee || piece.avoir) ? ''
                                    : 'x-hide-display';
                        },
                        getTip: function (v, meta, rec) {
                            // une ligne par evenement : certification, puis avoir s'il existe
                            return lignesEtatFne(rec).join('<br/>');
                        },
                        icon: 'resources/images/icons/facture-certifiee.svg',
                        scope: this,
                        handler: function (grid, rowIndex) {
                            var rec = grid.getStore().getAt(rowIndex);
                            var piece = PrestigeModeFne.piece(rec), avoir = piece.avoir;
                            if (piece.test) {
                                Ext.MessageBox.show({
                                    title: 'Certification de test',
                                    msg: 'Facture n&deg; ' + rec.get('str_CODE_FACTURE') + '<br/><br/>'
                                            + lignesEtatFne(rec).join('<br/>') + '<br/><br/>Cette pi&egrave;ce de test '
                                            + 'n\'emp&ecirc;che pas de certifier la facture en Production.',
                                    minWidth: 420, maxWidth: 560, buttons: Ext.MessageBox.OK, icon: Ext.MessageBox.INFO
                                });
                                return;
                            }
                            Ext.MessageBox.show({
                                title: avoir ? 'Avoir d&eacute;j&agrave; certifi&eacute;'
                                        : 'Facture d&eacute;j&agrave; certifi&eacute;e',
                                msg: 'Facture n&deg; ' + rec.get('str_CODE_FACTURE') + '<br/><br/>'
                                        + lignesEtatFne(rec).join('<br/>') + '<br/><br/>'
                                        + (avoir ? 'Un avoir FNE valide existe d&eacute;j&agrave; : cette facture '
                                                + 'ne peut plus &ecirc;tre certifi&eacute;e.'
                                                : 'Cette facture porte d&eacute;j&agrave; une certification FNE '
                                                + 'valide : elle ne peut pas &ecirc;tre certifi&eacute;e une '
                                                + 'seconde fois.'),
                                minWidth: 420,
                                maxWidth: 560,
                                buttons: Ext.MessageBox.OK,
                                icon: Ext.MessageBox.INFO
                            });
                        }
                    }]
            },
            {
                xtype: 'actioncolumn',
                hidden: false,
                width: 30,
                sortable: false,
                menuDisabled: true,
                items: [{

                        getClass: function (v, meta, rec) {

                            if (PrestigeModeFne.piece(rec).url) {
                                return '';
                            } else {
                                return 'x-hide-display';
                            }
                        },

                        // format SVG : net en 16 px comme sur les ecrans a forte densite
                        icon: 'resources/images/icons/telecharger-facture-fne.svg',
                        getTip: function (v, meta, rec) {
                            var piece = PrestigeModeFne.piece(rec);
                            return 'T&eacute;l&eacute;charger la facture certifi&eacute;e' + (piece.test ? ' en TEST' : '')
                                    + complementDateFne(' le ', piece.date, DATE_CERTIFICATION_INCONNUE);
                        },
                        scope: this,
                        handler: this.onOpenFneLink
                    }]
            },
            {
                xtype: 'actioncolumn',
                width: 30,
                sortable: false,
                menuDisabled: true,
                items: [{
                        getClass: function (v, meta, rec) {
                            var piece = PrestigeModeFne.piece(rec);
                            if (piece.certifiee && !piece.avoir && rec.get('AUTORISATION_AVOIR_FNE')
                                    && rec.get('str_STATUT') !== 'paid' && rec.get('str_STATUT') !== 'avoir') {
                                return '';
                            } else {
                                return 'x-hide-display';
                            }
                        },
                        icon: 'resources/images/icons/fam/retour.png',
                        getTip: function (v, meta, rec) {
                            var piece = PrestigeModeFne.piece(rec);
                            return (piece.test ? '&Eacute;mettre un avoir de TEST : facture certifi&eacute;e en test'
                                    : '&Eacute;mettre un avoir FNE (total) : facture certifi&eacute;e')
                                    + complementDateFne(' le ', piece.date, DATE_CERTIFICATION_INCONNUE);
                        },
                        scope: this,
                        handler: this.onAvoirFneClick
                    }, {
                        getClass: function (v, meta, rec) {
                            if (PrestigeModeFne.piece(rec).avoir) {
                                return '';
                            } else {
                                return 'x-hide-display';
                            }
                        },
                        getTip: function (v, meta, rec) {
                            var piece = PrestigeModeFne.piece(rec);
                            return (piece.test ? 'Avoir de TEST : ' : 'Avoir FNE : ') + piece.avoir
                                    + complementDateFne(', effectu&eacute; le ', piece.avoirDate);
                        },
                        icon: 'resources/images/icons/fam/recu.png',
                        scope: this,
                        handler: this.onOpenFneAvoirLink
                    }]
            },
            {
                xtype: 'actioncolumn',
                width: 30,
                sortable: false,
                menuDisabled: true,
                items: [{
                        icon: 'resources/images/icons/fam/grid.png',
                        tooltip: 'Detail Bordereau',
                        scope: this,
                        handler: this.viewdetailFacture
                    }]
            },
            {
                xtype: 'actioncolumn',
                width: 30,
                sortable: false,
                menuDisabled: true,
                items: [{
                        getClass: function (v, meta, rec) {
                            return 'printable';
                        },
                        getTip: function (v, meta, rec) {
                            return 'Imprimer Bordereau ';
                        },
                        scope: this,
                        handler: this.onPdfClick
                    }]
            },

            {
                xtype: 'actioncolumn',
                width: 30,
                sortable: false,
                menuDisabled: true,
                items: [{
                        getClass: function (v, meta, rec) {
                            return 'excel';
                        },
                        getTip: function (v, meta, rec) {
                            return 'Exporter au format Excel (montants modifiables, total en formule)';
                        },
                        scope: this,
                        handler: this.onExel
                    }]
            },
            {
                xtype: 'actioncolumn',
                width: 30,
                sortable: false,
                menuDisabled: true,
                items: [{
                        getClass: function (v, meta, rec) {
                            return 'word';
                        },
                        getTip: function (v, meta, rec) {
                            return 'Imprimer au format Word';
                        },
                        scope: this,
                        handler: this.onword
                    }]
            },

            {
                xtype: 'actioncolumn',
                width: 30,
                sortable: false,
                menuDisabled: true,
                items: [{
                        getClass: function (v, meta, rec) {
                            /* Retour du 09/09 : une facture de carnet depot se regle depuis le menu du carnet. */
                            if (rec.get('carnetDepot')) {
                                return 'x-hide-display';
                            }
                            if ((rec.get('str_STATUT') === "enable" || rec.get('str_STATUT') === "is_Process") && rec.get('ACTION_REGLER_FACTURE')) {
                                return 'nonregle';
                            } else if (rec.get('str_STATUT') === "group") {
                                return 'groupe';
                            } else if (rec.get('str_STATUT') === 'paid') {
                                return 'regle';
                            } else {
                                return 'x-hide-display';
                            }
                        },
                        getTip: function (v, meta, rec) {
                            if (rec.get('str_STATUT') === "enable" || rec.get('str_STATUT') === "is_Process") {
                                if (rec.get('ACTION_REGLER_FACTURE')) {
                                    return 'R&eacute;gler Facture';
                                } else {
                                    return 'Vous n\êtes pas autorisé';
                                }

                            } else if (rec.get('str_STATUT') === "group") {
                                return 'La facture est générée pour un groupe';
                            } else {
                                return 'Sold&eacute;e ';
                            }
                        },
                        // icon: 'resources/images/icons/fam/folder_go.png',
                        // tooltip: 'R&eacute;gler Facture',
                        scope: this,
                        handler: this.onPaidFactureClick
                    }]
            }
        ]);
    },
    onOpenFneLink: function (grid, rowIndex) {
        const rec = grid.getStore().getAt(rowIndex);
        const fneUrl = PrestigeModeFne.piece(rec).url;
        if (fneUrl) {
            window.open(fneUrl);
        }

    },
    onOpenFneAvoirLink: function (grid, rowIndex) {
        const rec = grid.getStore().getAt(rowIndex);
        const piece = PrestigeModeFne.piece(rec), fneAvoirUrl = piece.avoirUrl;
        if (fneAvoirUrl) {
            window.open(fneAvoirUrl);
        } else if (piece.avoir) {
            Ext.MessageBox.alert('Info', (piece.test ? 'Avoir de TEST : ' : 'Avoir FNE : ') + piece.avoir);
        }

    },
    onReleveFne: function () {
        const tiersPayantId = Ext.getCmp('lg_TIERS_PAYANT_ID').getValue();
        if (!tiersPayantId) {
            Ext.MessageBox.alert('Relevé FNE', 'Sélectionnez d\'abord un tiers payant dans la barre de recherche.');
            return;
        }
        const dtStart = Ext.getCmp('datedebut').getSubmitValue() || '';
        const dtEnd = Ext.getCmp('datefin').getSubmitValue() || '';
        window.open('../webservices/sm_user/facturation/ws_rp_releve_fne.jsp?tiersPayantId='
                + encodeURIComponent(tiersPayantId) + '&dtStart=' + dtStart + '&dtEnd=' + dtEnd);
    },
    onAvoirFneClick: function (grid, rowIndex) {
        const me = this;
        const rec = grid.getStore().getAt(rowIndex);
        const piece = PrestigeModeFne.piece(rec), modeVu = PrestigeModeFne.parametre();
        if (!piece.certifiee || piece.avoir || !rec.get('AUTORISATION_AVOIR_FNE')) {
            return;
        }
        if (piece.test) {
            PrestigeConfirmation.ligne('Avoir de test', 'Émettre un avoir de TEST pour la facture ' + rec.get('str_CODE_FACTURE')
                    + ' ?<br/>La facture et ses ventes ne changent pas dans Prestige.', function () {
                        me.doAvoirFne(rec.get('lg_FACTURE_ID'), grid, modeVu);
                    });
            return;
        }
        PrestigeConfirmation.ligne('Avoir FNE', 'Émettre un avoir total à la FNE pour la facture ' + rec.get('str_CODE_FACTURE')
                + ' ?<br/>Toutes les lignes certifiées seront retournées, la facture sera annulée sur Prestige et les ventes redeviendront facturables.<br/>Cette opération consomme un sticker et est irréversible.', function () {
                        me.doAvoirFne(rec.get('lg_FACTURE_ID'), grid, modeVu);
                    });
    },
    doAvoirFne: function (idFacture, grid, modeVu) {
        const progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'Avoir FNE en cours!');
        Ext.Ajax.request({
            url: '../api/v1/fne/invoices/avoir/' + idFacture + modeVu,
            method: 'POST',
            success: function (response) {
                progress.hide();
                let message = 'Avoir FNE émis';
                try {
                    const json = Ext.decode(response.responseText);
                    if (json.reference) {
                        message = (json.test ? 'Avoir de TEST émis, sans valeur fiscale ; la facture ne change pas dans Prestige. Référence : '
                                : 'Avoir FNE émis. Référence : ') + json.reference;
                    }
                    if (json.annulation) {
                        message += '<br/>La facture a été annulée : les ventes sont à nouveau facturables.';
                    } else if (json.warning) {
                        message += '<br/><b>' + json.warning + '</b>';
                    }
                } catch (e) {
                }
                // boite dimensionnee : un message de 2 ou 3 lignes etait tronque sur certains postes
                Ext.MessageBox.show({
                    title: 'Avoir FNE',
                    msg: message,
                    minWidth: 420,
                    maxWidth: 560,
                    buttons: Ext.MessageBox.OK,
                    icon: Ext.MessageBox.INFO
                });
                grid.getStore().reload();
            },
            failure: function (response) {
                progress.hide();
                let message = response.responseText;
                try {
                    const json = Ext.decode(response.responseText);
                    if (json.message) {
                        message = json.message;
                    }
                } catch (e) {
                }
                Ext.MessageBox.show({
                    title: 'Avoir FNE impossible',
                    msg: message,
                    minWidth: 420,
                    maxWidth: 560,
                    buttons: Ext.MessageBox.OK,
                    icon: Ext.MessageBox.WARNING
                });
            }
        });

    },
    shwoChoiceModal: function (grid, rowIndex) {
        const me = this, modeVu = PrestigeModeFne.parametre();
        const rec = grid.getStore().getAt(rowIndex);
        const choice = new Ext.data.Store({
            fields: ['code', 'libelle'],
            data: [{code: 'GROUPE_TAUX_TVA', libelle: 'Facture'},
                {code: 'PRODUIT_DETAIL', libelle: 'Produit'}]

        });

        const win = Ext.create('Ext.window.Window',
                {
                    extend: 'Ext.window.Window',
                    autoShow: true,
                    height: 200,
                    width: '40%',
                    modal: true,
                    title: 'Choix du type fe facturation',
                    closeAction: 'hide',
                    closable: true,
                    layout: {
                        type: 'vbox',
                        align: 'stretch'
                    },
                    items: [
                        {
                            xtype: 'form',
                            bodyPadding: 5,
                            modelValidation: true,
                            layout: {
                                type: 'vbox',
                                align: 'stretch'
                            },
                            items: [
                                {
                                    xtype: 'fieldset',
                                    layout: {
                                        type: 'hbox',
                                        align: 'stretch'
                                    },
                                    title: 'Type de facturation',
                                    items: [
                                        {
                                            xtype: 'combo',
                                            fieldLabel: 'Type de facturation',
                                            allowBlank: false,
                                            name: 'typeInvoice',
                                            flex: 1,
                                            valueField: 'code',
                                            displayField: 'libelle',
                                            typeAhead: true,
                                            queryMode: 'local',
                                            pageSize: 2,
                                            emptyText: 'Choisir un type...',
                                            store: choice
                                        }

                                    ]

                                }

                            ],
                            dockedItems: [
                                {
                                    xtype: 'toolbar',
                                    dock: 'bottom',
                                    ui: 'footer',
                                    layout: {
                                        pack: 'end',
                                        type: 'hbox'
                                    },
                                    items: [
                                        {
                                            xtype: 'button',
                                            text: 'Valider',
                                            handler: function (btn) {
                                                const formulaire = btn.up('form');
                                                if (formulaire.isValid()) {

                                                    const formValues = formulaire.getValues();
                                                    me.certify(rec.get('lg_FACTURE_ID'), formValues.typeInvoice, win, grid, modeVu);
                                                }
                                            }
                                        },
                                        {
                                            xtype: 'button',
                                            text: 'Annuler',
                                            handler: function (btn) {
                                                win.destroy();
                                            }

                                        }
                                    ]
                                }
                            ]
                        }
                    ]

                }


        );





    },

    certify: function (idFacture, typeInvoice, win, grid, modeVu) {
        const enTest = modeVu === '?mode=TEST';
        const progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
        Ext.Ajax.request({
            url: '../api/v1/fne/invoices/sign/' + idFacture + '/' + typeInvoice + modeVu,
            method: 'GET',
            success: function (response)
            {
                progress.hide();
                win.destroy();
                grid.getStore().reload();
                Ext.MessageBox.show({
                    title: 'Certification',
                    msg: enTest ? 'Facture certifi&eacute;e en TEST, sans valeur fiscale.' : 'Facture certifi&eacute;e.',
                    minWidth: 420,
                    maxWidth: 560,
                    buttons: Ext.MessageBox.OK,
                    icon: Ext.MessageBox.INFO
                });
            },
            failure: function (response)
            {
                progress.hide();
                win.destroy();
                grid.getStore().reload();
                // motif du refus renvoye par le serveur (facture deja certifiee, avoir deja emis...)
                var motif = '';
                try {
                    motif = Ext.JSON.decode(response.responseText, false).message || '';
                } catch (e) {
                }
                Ext.MessageBox.show({
                    title: 'Certification non effectu&eacute;e',
                    minWidth: 420,
                    maxWidth: 560,
                    msg: motif || 'La certification n\'a pas abouti. Consultez le Centre de Support pour le '
                            + 'd&eacute;tail.',
                    buttons: Ext.MessageBox.OK,
                    icon: Ext.MessageBox.WARNING
                });
            }
        });

    },
    onAddCreate: function () {
        /* demande du 28/10 (point 11) : la generation de facture s'ouvre dans une fenetre modale au-dessus de la liste,
           comme le reglement ; la liste est rechargee a la fermeture */
        var moi = this;
        var dejaOuvert = Ext.getCmp('addeditfactureID');
        if (dejaOuvert) {
            if (dejaOuvert.up('window')) {
                dejaOuvert.up('window').destroy();
            } else {
                dejaOuvert.destroy();
            }
        }
        Ext.create('Ext.window.Window', {
            title: 'Cr&eacute;er une facture',
            itemId: 'fenetreCreerFacture',
            modal: true,
            width: '95%',
            height: Math.max(500, Ext.getBody().getViewSize().height - 60),
            maximizable: true,
            autoScroll: true,
            layout: 'fit',
            items: [{
                    xtype: 'addeditfacture',
                    // la fenetre porte deja le titre
                    header: false,
                    nameintern: '0',
                    titre: 'Cr&eacute;er une facture'
                }],
            listeners: {
                close: function () {
                    if (!moi.isDestroyed && moi.onRechClick) {
                        moi.onRechClick();
                    }
                }
            }
        }).show();
    },
    onPaidFactureClick: function (grid, rowIndex) {
        var rec = grid.getStore().getAt(rowIndex);
        if (rec.get('carnetDepot')) {
            Ext.MessageBox.alert('Information', 'Cette facture est celle d\'un carnet dépôt : elle se règle depuis le menu Gestion carnet dépôt.');
            return;
        }

        if ((rec.get('str_STATUT') === "enable" || rec.get('str_STATUT') === "is_Process") && rec.get('ACTION_REGLER_FACTURE')) {
            // Reglement en fenetre modale (comme Detail Bordereau) : la liste des factures
            // reste en dessous et est actualisee a la fermeture de la fenetre
            var moi = this;
            var dejaOuvert = Ext.getCmp('doreglementmanagerID');
            if (dejaOuvert) {
                if (dejaOuvert.up('window')) {
                    dejaOuvert.up('window').destroy();
                } else {
                    dejaOuvert.destroy();
                }
            }
            Ext.create('Ext.window.Window', {
                title: 'Faire un r&eacute;glement [' + rec.get('str_CUSTOMER_NAME') + ']',
                modal: true,
                width: '95%',
                height: 620,
                maximizable: true,
                autoScroll: true,
                layout: 'fit',
                items: [{
                        xtype: 'doreglementmanager',
                        // La fenetre porte deja son titre : sans ceci, l'ecran de reglement
                        // ajoutait le sien ("Faire Reglement") juste en dessous, soit deux
                        // bandeaux l'un sur l'autre. On masque le bandeau interne ICI seulement :
                        // ouvert depuis les autres ecrans (liste des reglements, detail
                        // bordereau), ce meme composant s'affiche sans fenetre et son titre
                        // reste son seul reperage.
                        header: false,
                        odatasource: rec.data,
                        parentview: moi,
                        nameintern: rec.get('lg_FACTURE_ID'),
                        titre: 'Faire un r&eacute;glement'
                    }],
                listeners: {
                    close: function () {
                        moi.onRechClick();
                    }
                }
            }).show();
        } else if (rec.get('str_STATUT') === "group") {
            var xtype = "groupeInvoices";
            var alias = 'widget.' + xtype;

            testextjs.app.getController('App').onLoadNewComponentWithDataSource(xtype, "", rec.get('CODEGROUPE'), rec.data);

        }
    },
    viewdetailFacture: function (grid, rowIndex) {
        var rec = grid.getStore().getAt(rowIndex);
        new testextjs.view.sm_user.editfacture.action.detailTransactionTiersPayant({
            odatasource: rec.data,
            parentview: this,
            mode: "detail_transaction",
            titre: "Detail Bordereau [" + rec.get('str_CUSTOMER_NAME') + "]"
        });


    },

    onRemoveClick: function (grid, rowIndex) {
        var rec = grid.getStore().getAt(rowIndex);
        if (rec.get('fneUrl')) {
            Ext.MessageBox.show({
                title: 'Facture certifiée FNE',
                width: 360,
                msg: 'Cette facture est certifiée à la FNE : elle ne peut pas être supprimée.<br/>La régularisation passe par un avoir FNE (icône avoir).',
                buttons: Ext.MessageBox.OK,
                icon: Ext.MessageBox.WARNING
            });
            return;
        }
        if (rec.get('str_STATUT') !== "paid" && rec.get('isALLOWED')) {

            PrestigeConfirmation.ligne('Message', 'confirmez la suppresssion', function () {

                            myAppController.ShowWaitingProcess();
                            Ext.Ajax.request({
                                url: '../api/v1/facture-tiers-payant/transaction?mode=delete',
                                params: {
                                    lg_FACTURE_ID: rec.get('lg_FACTURE_ID'),
                                    mode: 'delete'
                                },
                                success: function (response)
                                {
                                    myAppController.StopWaitingProcess();

                                    var object = Ext.JSON.decode(response.responseText, false);
                                    if (object.success === "1") {
                                        Ext.MessageBox.alert('Infos', "La facture a &eacute;t&eacute; supprim&eacute;e");
                                    } else {
                                        Ext.MessageBox.show({
                                            title: 'Avertissement',
                                            width: 320,
                                            msg: (object.errors && object.errors !== 'null') ? object.errors : 'Cette facture a subit un r&eacute;glement',
                                            buttons: Ext.MessageBox.OK,
                                            icon: Ext.MessageBox.WARNING
                                        });

                                    }
                                    grid.getStore().reload();
                                },
                                failure: function (response)
                                {
                                    myAppController.StopWaitingProcess();
                                    var object = Ext.JSON.decode(response.responseText, false);
                                    //  alert(object);

                                    console.log("Bug " + response.responseText);
                                    Ext.MessageBox.alert('Error Message', response.responseText);

                                }
                            });

                        });

        }
    },
    onDeleteSelection: function () {
        var me = this;
        var selModel = me.getSelectionModel();
        var selection = selModel.getSelection();

        if (!selection || selection.length === 0) {
            Ext.MessageBox.alert('Information', 'Aucune facture s&eacute;lectionn&eacute;e.');
            return;
        }

        // On ne supprime que les factures autorisees et non soldees (meme regle que la
        // suppression unitaire); les autres sont ignorees.
        var deletable = [];
        var ignored = 0;
        Ext.each(selection, function (rec) {
            if (testextjs.view.sm_user.editfacture.EditFactureManager.estSupprimable(rec)) {
                deletable.push(rec);
            } else {
                ignored++;
            }
        });

        if (deletable.length === 0) {
            Ext.MessageBox.alert('Information',
                    'Aucune des factures s&eacute;lectionn&eacute;es n\'est supprimable (sold&eacute;es ou non autoris&eacute;es).');
            return;
        }

        var msg = 'Confirmez la suppression de ' + deletable.length + ' facture(s)';
        if (ignored > 0) {
            msg += ' (' + ignored + ' ignor&eacute;e(s) : sold&eacute;es ou non autoris&eacute;es)';
        }
        msg += ' ?';

        Ext.MessageBox.confirm('Message', msg, function (btn) {
            if (btn !== 'yes') {
                return;
            }
            myAppController.ShowWaitingProcess();
            var done = 0, failed = 0, total = deletable.length;

            // Suppression en cascade : une facture apres l'autre (sequentiel).
            var deleteNext = function (index) {
                if (index >= total) {
                    myAppController.StopWaitingProcess();
                    selModel.deselectAll();
                    me.getStore().reload();
                    Ext.MessageBox.show({
                        title: 'R&eacute;sultat',
                        width: 340,
                        msg: done + ' facture(s) supprim&eacute;e(s)'
                                + (failed > 0 ? ', ' + failed + ' &eacute;chec(s)' : '')
                                + (ignored > 0 ? ', ' + ignored + ' ignor&eacute;e(s)' : ''),
                        buttons: Ext.MessageBox.OK,
                        icon: (failed > 0 ? Ext.MessageBox.WARNING : Ext.MessageBox.INFO)
                    });
                    return;
                }
                var rec = deletable[index];
                Ext.Ajax.request({
                    url: '../api/v1/facture-tiers-payant/transaction?mode=delete',
                    params: {
                        lg_FACTURE_ID: rec.get('lg_FACTURE_ID'),
                        mode: 'delete'
                    },
                    callback: function (options, success, response) {
                        if (success) {
                            var object = Ext.JSON.decode(response.responseText, true);
                            if (object && object.success === '1') {
                                done++;
                            } else {
                                failed++;
                            }
                        } else {
                            failed++;
                        }
                        deleteNext(index + 1);
                    }
                });
            };
            deleteNext(0);
        });
    },
    onEditClick: function (grid, rowIndex) {
        var rec = grid.getStore().getAt(rowIndex);

        var xtype = "addeditfacture";
        var alias = 'widget.' + xtype;
        testextjs.app.getController('App').onLoadNewComponentWithDataSource(xtype, "G&eacute;n&eacute;ration de facture", rec.get('lg_FACTURE_ID'), rec.data);



    },
    /**
     * Plan du 21/11, point 9 : panneau « Déjà facturé ? ». Champ (nom, matricule ou numero de bon ; Entree = chercher),
     * puis un bon par ligne : bon, ticket, client, matricule, date de vente, montant du tiers payant, organisme, et la
     * facture qui le contient (un clic l'ouvre) ou « Non facturé » (avec les factures annulees qui l'ont porte).
     */
    panneauDejaFacture: function () {
        var me = this;
        var statuts = {enable: '\u00e0 r\u00e9gler', paid: 'r\u00e9gl\u00e9e', is_Process: 'en cours de r\u00e8glement', avoir: 'annul\u00e9e (avoir)', 'delete': 'supprim\u00e9e'};
        var html = Ext.String.htmlEncode;
        var store = Ext.create('Ext.data.Store', {fields: ['id', 'bon', 'ticket', 'client', 'matricule', 'dateVente', {name: 'montant', type: 'int'},
                'organisme', 'etat', 'statutFacture', 'facture', 'annulees'], data: []});
        return {
            xtype: 'panel', dock: 'top', itemId: 'panneauDejaFacture', hidden: true, height: 270, layout: {type: 'vbox', align: 'stretch'},
            bodyStyle: 'border-top:2px solid #2e86c1', statuts: statuts,
            items: [{xtype: 'container', layout: {type: 'hbox', align: 'middle'}, padding: '6 8', defaults: {margin: '0 8 0 0'}, items: [
                        {xtype: 'textfield', itemId: 'dfRecherche', width: 380, emptyText: '\uD83D\uDD0D Nom du client, matricule ou num\u00e9ro de bon (ou une partie)\u2026',
                            listeners: {specialkey: function (f, e) {
                                    if (e.getKey() === e.ENTER) {
                                        e.stopEvent();
                                        me.chercherDejaFacture();
                                    }
                                }}},
                        {xtype: 'button', itemId: 'dfChercher', text: 'Chercher', iconCls: 'searchicon', handler: function () {
                                me.chercherDejaFacture();
                            }},
                        {xtype: 'component', itemId: 'dfEtat', flex: 1, style: 'color:#5d6d7e', html: 'Toutes les factures, sans limite de p\u00e9riode.'},
                        {xtype: 'button', itemId: 'dfFermer', text: 'Fermer', handler: function () {
                                me.down('#btnDejaFacture').toggle(false);
                            }}]},
                {xtype: 'gridpanel', itemId: 'dfResultats', flex: 1, store: store, columnLines: true, margin: '0 8 6 8',
                    viewConfig: {emptyText: '<div style="padding:12px;color:#7f8c8d">Saisissez un nom, un matricule ou un num\u00e9ro de bon, puis Entr\u00e9e.</div>',
                        deferEmptyText: false, markDirty: false},
                    columns: [{text: 'N\u00b0 bon', dataIndex: 'bon', width: 110},
                        {text: 'Ticket', dataIndex: 'ticket', width: 110},
                        {text: 'Client', dataIndex: 'client', flex: 1, minWidth: 150},
                        {text: 'Matricule', dataIndex: 'matricule', width: 110},
                        {text: 'Date vente', dataIndex: 'dateVente', width: 85},
                        {text: 'Montant', dataIndex: 'montant', width: 85, align: 'right', renderer: amountformat},
                        {text: 'Organisme', dataIndex: 'organisme', width: 150},
                        {text: 'Facture', dataIndex: 'etat', flex: 1, minWidth: 230, renderer: function (v, m, rec) {
                                var f = rec.get('facture'), a = rec.get('annulees') || [];
                                var annulees = a.length ? '<div style="color:#7f8c8d;font-size:11px">' + Ext.Array.map(a, function (x) {
                                    return 'facture ' + html(x.code) + ' du ' + html(x.date) + ' ' + (statuts[x.statut] || html(x.statut));
                                }).join(' ; ') + '</div>' : '';
                                if (v === 'FACTURE' && f) {
                                    m.tdAttr = 'data-qtip="Ouvrir la facture"';
                                    return '<a href="#" class="df-ouvrir" style="font-weight:bold">Facture ' + html(f.code) + '</a> du ' + html(f.date)
                                            + ' \u2014 ' + html(f.organisme) + ' (' + (statuts[f.statut] || html(f.statut)) + ')' + annulees;
                                }
                                return '<span class="df-non" style="color:#c0392b;font-weight:bold">Non factur\u00e9</span>' + annulees;
                            }}],
                    listeners: {cellclick: function (v, td, col, rec, tr, row, e) {
                            if (e.getTarget('.df-ouvrir')) {
                                e.preventDefault();
                                me.ouvrirFactureDejaFacture(rec);
                            }
                        }}}]
        };
    },
    onDejaFacture: function (b, actif) {
        var p = this.down('#panneauDejaFacture');
        p.setVisible(actif);
        if (!actif) {
            /* retour du 22/11 : Fermer (ou « Déjà facturé ? » a nouveau) vide la recherche faite */
            p.down('#dfRecherche').setValue('');
            p.down('#dfResultats').getStore().removeAll();
            p.down('#dfEtat').update('Toutes les factures, sans limite de p\u00e9riode.');
        }
        if (actif) {
            var f = p.down('#dfRecherche');
            Ext.defer(function () {
                if (!f.isDestroyed && f.isVisible(true)) {
                    f.focus();
                }
            }, 150);
        }
    },
    chercherDejaFacture: function () {
        var me = this, p = me.down('#panneauDejaFacture'), g = p.down('#dfResultats'), etat = p.down('#dfEtat');
        var texte = Ext.String.trim(p.down('#dfRecherche').getValue() || '');
        if (texte.length < 2) {
            etat.update('<span style="color:#c0392b">Saisissez au moins 2 caract\u00e8res.</span>');
            return;
        }
        g.setLoading('Recherche\u2026');
        Ext.Ajax.request({url: '../api/v1/facture-tiers-payant/deja-facture', method: 'GET', params: {q: texte}, timeout: 120000,
            success: function (r) {
                g.setLoading(false);
                var o = Ext.decode(r.responseText, true) || {};
                if (!o.success) {
                    g.getStore().removeAll();
                    etat.update('<span style="color:#c0392b">' + Ext.String.htmlEncode(o.message || 'Recherche impossible.') + '</span>');
                    return;
                }
                g.getStore().loadData(o.data || []);
                etat.update(o.total === 0 ? 'Aucun bon trouv\u00e9.' : o.total + ' bon(s) : ' + o.factures + ' factur\u00e9(s), ' + (o.total - o.factures)
                        + ' non factur\u00e9(s)' + (o.tronque ? ' \u2014 les ' + o.limite + ' plus r\u00e9cents ; pr\u00e9cisez la recherche.' : '.'));
            },
            failure: function () {
                g.setLoading(false);
                etat.update('<span style="color:#c0392b">Le serveur ne r\u00e9pond pas.</span>');
            }});
    },
    ouvrirFactureDejaFacture: function (rec) {
        var f = rec.get('facture');
        if (!f) {
            return;
        }
        new testextjs.view.sm_user.editfacture.action.detailTransactionTiersPayant({
            odatasource: {lg_FACTURE_ID: f.id, str_CUSTOMER_NAME: f.organisme, str_CODE_FACTURE: f.code},
            parentview: this,
            mode: "detail_transaction",
            titre: "Detail Bordereau [" + f.organisme + "]"
        });
    },
    /**
     * Retour du 22/11 : groupe choisi (null : tous). La liste des tiers payants ne propose plus que ceux du groupe ; le
     * tiers payant deja choisi reste s'il est du groupe, sinon il est retire ; puis la recherche est relancee.
     */
    changerGroupe: function (groupe) {
        var me = this, tp = Ext.getCmp('lg_TIERS_PAYANT_ID'), st = tp.getStore(), proxy = st.getProxy();
        if ((me.groupeActif || null) === (groupe || null)) {
            return;
        }
        me.groupeActif = groupe || null;
        if (groupe) {
            proxy.setExtraParam('groupe', groupe);
        } else {
            delete proxy.extraParams.groupe;
        }
        tp.lastQuery = null;
        st.load({params: {query: ''}, callback: function () {
                var choisi = tp.getValue();
                if (groupe && choisi && st.findExact('lg_TIERS_PAYANT_ID', choisi) < 0) {
                    tp.clearValue();
                }
                me.onRechClick();
            }});
    },
    onRechClick: function () {
        var val = Ext.getCmp('rechecherFacture').getValue();
        var lg_customer_id = "";

        if (Ext.getCmp('lg_TIERS_PAYANT_ID').getValue() !== null && Ext.getCmp('lg_TIERS_PAYANT_ID').getValue() !== "") {
            lg_customer_id = Ext.getCmp('lg_TIERS_PAYANT_ID').getValue();
        }
        let filtreImpayes = Ext.getCmp('filtreImpayes').getValue();
        if (filtreImpayes == null || filtreImpayes == undefined) {
            filtreImpayes = '';
        }

        var me = this;
        this.getStore().load({
            params: {
                search_value: val,
                lg_customer_id: lg_customer_id,
                dt_fin: Ext.getCmp('datefin').getSubmitValue(),
                dt_debut: Ext.getCmp('datedebut').getSubmitValue(),
                'impayes': filtreImpayes,
                groupe: groupeFactureChoisi()
            },
            callback: function () {
                if (!me.cible || me.isDestroyed) {
                    return;
                }
                var cible = me.cible, i = me.getStore().findExact('str_CODE_FACTURE', cible);
                me.cible = null;
                if (i >= 0) {
                    /* mise en evidence sans cocher la ligne (la coche sert aux actions groupees) */
                    if (!Ext.get('fm-cible-style')) {
                        Ext.util.CSS.createStyleSheet('.fm-cible td.x-grid-cell{background:#e3f0fd !important;font-weight:bold}', 'fm-cible-style');
                    }
                    me.getView().addRowCls(i, 'fm-cible');
                    me.getView().focusRow(i);
                }
            }});
        sessionStorage.setItem('impayes', filtreImpayes);
        sessionStorage.setItem('customer', lg_customer_id);
        sessionStorage.setItem('searchQuery', val);
        sessionStorage.setItem('datefin', Ext.getCmp('datefin').getSubmitValue());
        sessionStorage.setItem('dateStart', Ext.getCmp('datedebut').getSubmitValue());
        sessionStorage.removeItem('codeGroupe');

    },
    onExel: function (grid, rowIndex) {
        var rec = grid.getStore().getAt(rowIndex);
        // Vrai classeur construit a partir des donnees. L'ancien export
        // (invoiceServlet?action=exls) passait le PDF deja mis en page a Jasper : le fichier
        // reproduisait le dessin de la facture, et les montants, deja transformes en texte,
        // n'etaient pas des nombres pour Excel - donc ni modifiables, ni sommables.
        window.location = '../api/v1/facture-tiers-payant/export-excel/' + rec.get('lg_FACTURE_ID');
    },
    onword: function (grid, rowIndex) {
        var rec = grid.getStore().getAt(rowIndex);

        var lg_FACTURE_ID = rec.get('lg_FACTURE_ID');

        window.location = '../invoiceServlet?action=docx&lg_FACTURE_ID=' + lg_FACTURE_ID;



    },

    onPdfClick: function (grid, rowIndex) {
        var rec = grid.getStore().getAt(rowIndex);
        var typeFacture = rec.get('lg_TYPE_FACTURE_ID');
        var lg_FACTURE_ID = rec.get('lg_FACTURE_ID');
        if (typeFacture === "tiers payant") {
            var linkUrl = url_services_pdf_tiers_payant + lg_FACTURE_ID;
            window.open(linkUrl);

        } else {
            var linkUrl = url_services_pdf_fournisseurs + lg_FACTURE_ID;
            window.open(linkUrl);
        }

    },
    onPrint: function () {
        let lg_customer_id = Ext.getCmp('lg_TIERS_PAYANT_ID').getValue(),
                dt_fin = Ext.getCmp('datefin').getSubmitValue(), dt_debut = Ext.getCmp('datedebut').getSubmitValue();
        // Sans periode, le releve sort vierge : on exige la date debut et la date fin.
        if (!dt_debut || !dt_fin) {
            Ext.MessageBox.alert('Information',
                    'Veuillez renseigner la p&eacute;riode (date d&eacute;but et date fin) avant d\'imprimer le relev&eacute; des factures.');
            return;
        }
        if (Ext.getCmp('lg_TIERS_PAYANT_ID').getValue() === null) {
            lg_customer_id = "";
        }
        let filtreImpayes = Ext.getCmp('filtreImpayes').getValue();
        if (filtreImpayes == null || filtreImpayes == undefined) {
            filtreImpayes = '';
        }
        const search_value = Ext.getCmp('rechecherFacture').getValue();

        window.open("../releveFactureServlet" + "?lg_customer_id=" + lg_customer_id + "&dt_debut=" + dt_debut + "&dt_fin=" + dt_fin + "&search_value=" + search_value + "&impayes=" + filtreImpayes + '&codeFacture=' + '&groupe=' + groupeFactureChoisi());
    },
    exportToExcel: function () {
        var lg_customer_id = Ext.getCmp('lg_TIERS_PAYANT_ID').getValue(),
                dt_fin = Ext.getCmp('datefin').getSubmitValue(), dt_debut = Ext.getCmp('datedebut').getSubmitValue()
                ;
        if (Ext.getCmp('lg_TIERS_PAYANT_ID').getValue() === null) {
            lg_customer_id = "";
        }
        let filtreImpayes = Ext.getCmp('filtreImpayes').getValue();
        if (filtreImpayes == null || filtreImpayes == undefined) {
            filtreImpayes = '';
        }
        var search_value = Ext.getCmp('rechecherFacture').getValue();
        window.location = "../FactureDataExport?action=facture&lg_customer_id=" + lg_customer_id + "&dt_debut=" + dt_debut + "&dt_fin=" + dt_fin + "&search_value=" + search_value + "&impayes=" + filtreImpayes + '&groupe=' + groupeFactureChoisi();

    }

});