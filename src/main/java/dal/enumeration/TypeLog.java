/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package dal.enumeration;

/**
 *
 * @author Kobena
 */
public enum TypeLog {
    DECONDITIONNEMENT("Deconditionnement de produit", true),
    MODIFICATION_PRIX_VENTE_PRODUIT("Modification prix de vente de produit", true),
    ANNULATION_DE_VENTE("Annulation de vente", true), SUPPRESION_DE_FACTURE("Suppression de facture", true),
    DESACTIVATION_DE_PRODUIT("Désactivation de produit", true), SUPPRESSION_DE_PRODUIT("Suppression de produit", true),
    ACTIVATION_DE_PRODUIT("Activation de produit", true), AJUSTEMENT_DE_PRODUIT("Ajustement de produit", true),
    VALIDATION_DE_CAISSE("Validation de caisse", true), ANNULATION_DE_CAISSE("Annulation de caisse", true),
    MVT_DE_CAISSE("Mouvement de caisse", true), ENTREE_EN_STOCK("Entrée en stock de BL", true),
    ATTRIBUTION_DE_FOND_DE_CAISSE("Attribution de fond de caisse", true),
    MODIFICATION_DATE_SYSTEME("Modification de la date système", true), IVENTAIRE("Inventaire du stock", true),
    GENERATION_DE_FACTURE("Génération de facture", true),
    MODIFICATION_INFO_PRODUIT_COMMANDE("Modification info produit à la commande", true),
    QUANTITE_UG("Entrée quantité UG", true), MODIFICATION_INFO_VENTE("Modification de vente", true),
    RETOUR_FOURNISSEUR("Retour fournisseur", true), SAISIS_PERIMES("Saisis de périmés", true),
    VALIDATION_DE_FOND_DE_CAISSE("Validation de fond de caisse ", true), AUTHENTIFICATION("Authentification", true),
    DECONNECTION("Deconnection", true), CLOTURE_CAISSE("Cloture de caisse", true),
    OUVERTURE_CAISSE_AUTO("Ouverture de de caisse automatique", false), OUVERTURE_CAISSE("Ouverture  de caisse", true),
    MODIFICATION_DATE_VENTE_CREDIT("Modification de date de vente a crédit", true),
    AVOIR_PRODUIT("Reception avoir", true),
    MODIFICATION_PA_PRODUIT_COMMANDE("Modification prix d'achat produit à la commande", false),
    MODIFICATION_PU_PRODUIT_COMMANDE("Modification prix de vente produit à la commande", false),
    MVT_DE_CAISSE_REGLEMENT_DIFFERE("Règlement différé", false),
    MVT_DE_CAISSE_REGLEMENT_DEPOT("Règlement dépôt", false), MODIFICATION_VENTE("Modification de vente", true),
    AJOUT_DE_NOUVEAU_PRODUIT("Ajout de nouveau produit", true),
    AJOUT_DE_DETAIL_PRODUIT("Creation de detail de  produit", true),
    // La colonne typeLog est persistee en ORDINAL : toute nouvelle valeur
    // s'ajoute OBLIGATOIREMENT en fin de liste.
    DESACTIVATION_UTILISATEUR("Désactivation d'utilisateur", true),
    ACTIVATION_UTILISATEUR("Activation d'utilisateur", true),
    // demande mobile 56 : nom d'un appareil enregistre (ajoute a la fin : le type est enregistre par son rang)
    NOM_APPAREIL("Nom d'appareil", true),
    // demande mobile 57 : borne de pointage enrolee, retiree, pointage par une borne (ajoute a la fin : rang)
    BORNE_POINTAGE("Borne de pointage", true),
    // Centre de support : reglages du serveur (MariaDB, Payara) appliques par le super administrateur (rang)
    REGLAGE_SERVEUR("Réglage du serveur", true),
    // faille de droits du 31/10 : acces de depannage ouvert ou ferme (ajoute a la fin : rang)
    SECURITE_DROITS("Droits et accès sensibles", true),
    // cas 3 du 03/11/2026 : produit coche / decoche « ordonnancier » ou « sensible » (ajoute a la fin : rang)
    ORDONNANCIER_PRODUIT("Produit ordonnancier ou sensible", true),
    // plan du 09/11, point 13 : envoi d'un message (ticket Z par SMS ou WhatsApp) ; ajoute a la fin : rang
    ENVOI_MESSAGE("Envoi de message", true),
    // plan du 19/11, point 12 : modification des informations d'un BL et reglement d'un BL ; ajoutes a la fin : rang
    MODIFICATION_BL("Modification d'un BL", true), REGLEMENT_BL("Règlement d'un BL", true),
    // plan du 19/11, point 16 : reglement fournisseur, son annulation, date de depart du suivi ; ajoutes a la fin :
    // rang
    REGLEMENT_FOURNISSEUR("Règlement fournisseur", true),
    ANNULATION_REGLEMENT_FOURNISSEUR("Annulation de règlement fournisseur", true),
    DATE_DEPART_REGLEMENTS_FRS("Date de départ des règlements fournisseurs", true),
    // retours du 23/11 : modification de la fiche article (champ, avant, apres) ; ajoute a la fin : rang
    MODIFICATION_FICHE_PRODUIT("Modification de fiche article", true),
    // retour du 06/12/2026 : creation, modification, nouvelle version, activation, desactivation et suppression d'un
    // kit ; ajoute a la fin : rang
    KIT("Kits", true),
    // 09/12/2026 (produits sous seuil non suggeres) : suppression d'une suggestion entiere, avec ses produits ; ajoute
    // a la fin : rang
    SUGGESTION("Suggestions de commande", true),
    // demande mobile 90 (23/12/2026) : BL en pointage passe d'un utilisateur a l'autre sur le meme terminal ; ajoute a
    // la fin : rang
    REPRISE_POINTAGE_BL("Reprise du pointage d'un BL", true),
    // 13/12/2026 : fusion de produits et son annulation ; ajoute a la fin : rang
    FUSION_PRODUIT("Fusion de produits", true);

    private final String value;
    private final boolean checked;

    public String getValue() {
        return value;
    }

    public boolean isChecked() {
        return checked;
    }

    private TypeLog(String value, boolean checked) {
        this.value = value;
        this.checked = checked;
    }

}
