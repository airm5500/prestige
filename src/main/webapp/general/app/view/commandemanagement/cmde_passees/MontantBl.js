/* global Ext */

/**
 * Plan du 03/12, point 9c : montant TTC d'un bon de livraison, calcule a partir de ce qui est saisi dans la creation
 * du BL (montant hors taxe + montant de la TVA), exactement comme le serveur l'enregistre (int_HTTC = int_MHT +
 * int_TVA). Le calcul se fait en centimes entiers : aucune erreur d'arrondi des nombres a virgule (0,1 + 0,2).
 * Verifie par src/test/e2e/commande/test-coherence-ttc-bl-0312.js (milliers de bons tires au hasard, graine fixe).
 */
Ext.define('testextjs.view.commandemanagement.cmde_passees.MontantBl', {
    singleton: true,

    /**
     * Texte saisi -> centimes entiers ; vide -> 0 ; texte qui n'est pas un montant (« 12.5.3 », « - ») -> null.
     * La virgule vaut le point.
     */
    centimes: function (texte) {
        var t = (texte === null || texte === undefined) ? '' : String(texte).replace(/\s/g, '').replace(',', '.');
        if (t === '') {
            return 0;
        }
        var m = /^(\d+)(?:\.(\d*))?$/.exec(t);
        if (!m) {
            return null;
        }
        var dec = ((m[2] || '') + '00').slice(0, 3);
        /* au-dela de 2 decimales : arrondi au centime le plus proche */
        return Number(m[1]) * 100 + Number(dec.slice(0, 2)) + (Number(dec.charAt(2)) >= 5 ? 1 : 0);
    },

    /** TTC en centimes (HT + TVA), ou null si l'un des deux montants n'est pas lisible. */
    ttcCentimes: function (ht, tva) {
        var h = this.centimes(ht), t = this.centimes(tva);
        return (h === null || t === null) ? null : h + t;
    },

    /** Centimes -> « 12 345 » ou « 12 345,50 » (espaces entre milliers, virgule, centimes seulement s'il y en a). */
    formater: function (c) {
        if (c === null || c === undefined) {
            return '';
        }
        var entier = String(Math.floor(c / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '), reste = c % 100;
        return entier + (reste ? ',' + (reste < 10 ? '0' : '') + reste : '');
    },

    /** Texte du champ bleu : « 12 345 F CFA », ou un rappel si un montant n'est pas lisible. */
    libelle: function (ht, tva) {
        var c = this.ttcCentimes(ht, tva);
        return c === null ? 'Montant HT ou TVA invalide' : this.formater(c) + ' F CFA';
    }
});
