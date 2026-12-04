/* global Ext */

/**
 * Plan du 03/12, point 9c : montant TTC d'un bon de livraison, calcule a partir de ce qui est saisi dans la creation
 * du BL (montant hors taxe + montant de la TVA), exactement comme le serveur l'enregistre (int_HTTC = int_MHT +
 * int_TVA). Le texte est lu en centimes entiers (aucune erreur des nombres a virgule, 0,1 + 0,2), puis chaque montant
 * est arrondi au franc (0,5 vers le haut) : c'est ce qui est envoye et enregistre.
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

    /**
     * Texte saisi -> francs entiers, arrondis au franc le plus proche (0,5 vers le haut) ; null si illisible.
     * Le franc CFA n'a pas de centimes et le serveur enregistre des entiers (int_MHT, int_TVA) : c'est ce montant
     * qui est envoye (defaut du 04/12 : « 1250.5 » etait refuse et le BL n'etait pas cree).
     */
    francs: function (texte) {
        var c = this.centimes(texte);
        return c === null ? null : Math.floor((c + 50) / 100);
    },

    /** TTC en francs, exactement comme le serveur l'enregistre (int_HTTC = int_MHT + int_TVA), ou null. */
    ttcFrancs: function (ht, tva) {
        var h = this.francs(ht), t = this.francs(tva);
        return (h === null || t === null) ? null : h + t;
    },

    /** Francs -> « 12 345 » (espaces entre milliers). */
    formater: function (f) {
        if (f === null || f === undefined) {
            return '';
        }
        return String(f).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    },

    /** Texte du champ bleu : « 12 345 F CFA », ou un rappel si un montant n'est pas lisible. */
    libelle: function (ht, tva) {
        var f = this.ttcFrancs(ht, tva);
        return f === null ? 'Montant HT ou TVA invalide' : this.formater(f) + ' F CFA';
    }
});
