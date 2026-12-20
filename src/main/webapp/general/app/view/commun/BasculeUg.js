/* global Ext */

/*
 * Unites gratuites (conception validee le 20/12) : bouton a deux positions « UG déduites » / « UG comptées » des cinq
 * ecrans de chiffre (Balance Vente/Caisse2, Tableau bord pharmacien, Statistique sur TVA2, Rapport activité, Ticket Z,
 * et leurs copies « tout compris »).
 *
 *  - cache tant que le site n'a pas KEY_CHECK_UG = 1 (lu sur /common/checkug a l'affichage) : sans ce parametre, aucune
 *    part UG n'est retiree et le bouton n'aurait pas d'effet ;
 *  - position par defaut « UG déduites » : la part UG enregistree avec la vente est retiree, comme avant ;
 *  - « UG comptées » (enfonce) : chiffre complet ; les controleurs envoient avecUg=true a la recherche et aux editions ;
 *  - un clic relance la recherche de l'ecran (bouton itemId « relancer » de la meme barre : rechercher ou afficher),
 *    sans fenetre surgissante.
 * Ticket Z (reponse du 20/12) : parDefaut 'comptees' ; le Z compte les UG a l'ouverture (il se rapproche de l'argent
 * encaisse) et le bouton enfonce passe en « UG déduites » (deduireUg).
 * Lecture par les controleurs : testextjs.view.commun.BasculeUg.avecUg(ecran) / deduireUg(ecran).
 */
Ext.define('testextjs.view.commun.BasculeUg', {
    extend: 'Ext.button.Button',
    alias: 'widget.basculeug',
    itemId: 'basculeUg',
    enableToggle: true,
    hidden: true,
    /** itemId du bouton de recherche de la meme barre, declenche apres un clic. */
    relancer: 'rechercher',
    /** position a l'ouverture : 'deduites' (ecrans de chiffre) ou 'comptees' (Ticket Z) */
    parDefaut: 'deduites',
    textes: {deduites: 'UG déduites', comptees: 'UG comptées'},
    infos: {
        deduites: 'Unités gratuites déduites du chiffre (réglage du site). Cliquer pour les compter.',
        comptees: 'Unités gratuites comptées : chiffre complet. Cliquer pour les déduire.'
    },

    statics: {
        /** vrai si l'ecran est en position « UG comptées » (ecrans dont la position par defaut est « déduites ») */
        avecUg: function (ecran) {
            var b = ecran && ecran.down ? ecran.down('#basculeUg') : null;
            return !!(b && b.pressed && b.parDefaut !== 'comptees');
        },
        /** vrai si l'ecran est en position « UG déduites » (Ticket Z, dont la position par defaut est « comptées ») */
        deduireUg: function (ecran) {
            var b = ecran && ecran.down ? ecran.down('#basculeUg') : null;
            return !!(b && b.pressed && b.parDefaut === 'comptees');
        }
    },

    initComponent: function () {
        var me = this;
        me.text = me.textes[me.position(false)];
        me.tooltip = me.infos[me.position(false)];
        me.callParent(arguments);
        me.on('toggle', me.surBascule, me);
        me.on('afterrender', me.lireReglage, me, {single: true});
    },

    lireReglage: function () {
        var me = this;
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/common/checkug',
            success: function (response) {
                var r = Ext.JSON.decode(response.responseText, true);
                if (!me.isDestroyed && r && r.success) {
                    me.setVisible(r.data === true);
                }
            }
        });
    },

    /** position affichee selon l'etat du bouton (enfonce = l'autre position que celle d'ouverture) */
    position: function (enfonce) {
        var defaut = this.parDefaut === 'comptees' ? 'comptees' : 'deduites';
        return enfonce ? (defaut === 'comptees' ? 'deduites' : 'comptees') : defaut;
    },

    surBascule: function (b, enfonce) {
        var me = this, cle = me.position(enfonce);
        me.setText(me.textes[cle]);
        me.setTooltip(me.infos[cle]);
        var barre = me.up('toolbar') || me.ownerCt;
        var lancer = barre ? barre.down('#' + me.relancer) : null;
        for (var p = me.up('panel'); p && !lancer; p = p.up('panel')) {
            lancer = p.down('#' + me.relancer);
        }
        if (!lancer) {
            return;
        }
        if (!lancer.disabled) {
            me.relancerSur(lancer);
            return;
        }
        /*
         * Recherche occupee (bouton desactive pendant un calcul) : la relance attend que la recherche redevienne
         * disponible, sinon l'ecran garderait les chiffres de l'ancienne position sous le texte de la nouvelle
         * (contre-verification du 20/12). Une seule relance en attente, quel que soit le nombre de clics.
         */
        if (!me.relanceEnAttente) {
            me.relanceEnAttente = true;
            lancer.on('enable', function () {
                me.relanceEnAttente = false;
                if (!me.isDestroyed && !lancer.isDestroyed) {
                    /* apres la fin du traitement en cours (la grille finit de se remplir) */
                    Ext.defer(function () {
                        if (!lancer.disabled) {
                            me.relancerSur(lancer);
                        }
                    }, 1);
                }
            }, me, {single: true});
        }
    },

    /** evenement click (controleurs) et handler (ecrans qui en ont un), comme un vrai clic */
    relancerSur: function (lancer) {
        if (lancer.fireHandler) {
            lancer.fireHandler();
        } else {
            lancer.fireEvent('click', lancer);
        }
    }
});
