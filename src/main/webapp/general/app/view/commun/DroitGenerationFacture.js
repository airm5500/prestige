/* global Ext */

/*
 * Demande du 31/12 : droit « Autorisation génération de facture » (P_GENERATION_FACTURE). Les boutons « Créer une
 * facture » sont masques au depart et n'apparaissent que si le serveur confirme le droit. Le serveur refuse aussi la
 * generation (403) : masquer le bouton ne suffit pas.
 */
Ext.define('testextjs.view.commun.DroitGenerationFacture', {
    singleton: true,
    /** Affiche les composants masques (tableau de selecteurs) de la vue si l'utilisateur peut generer des factures. */
    afficher: function (vue, selecteurs) {
        Ext.Ajax.request({
            url: '../api/v1/facturation/generation/autorisation',
            method: 'GET',
            success: function (response) {
                var o = Ext.JSON.decode(response.responseText, true) || {};
                if (o.authorize !== true || vue.isDestroyed) {
                    return;
                }
                Ext.Array.each(selecteurs, function (s) {
                    var c = vue.down(s);
                    if (c) {
                        c.show();
                    }
                });
            }
        });
    },
    /** Message a afficher quand la generation echoue : le motif du serveur (droit manquant) ou le numero d'erreur. */
    motif: function (response) {
        var o = response && response.responseText ? Ext.JSON.decode(response.responseText, true) : null;
        return Ext.String.htmlEncode((o && (o.msg || o.message)) || ('La génération des factures a échoué (erreur '
                + ((response && response.status) || 'réseau') + ').'));
    }
});
